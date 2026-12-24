from __future__ import annotations

import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import DEFAULT_TRADER_CODE, FEE_RATE, INR_TO_USD
from app.database import get_db
from app.models.db_models import Account, Instrument, OrderModel, Position, TradeModel
from app.models.schemas import OrderCreateRequest
from app.services.engine_adapter import matching_engine
from app.services.pubsub import event_bus
from app.services.serialization import order_to_dto, snapshot_to_dto, trade_to_dto

router = APIRouter(prefix="/api/v1", tags=["orders"])


async def _get_account(db: AsyncSession) -> Account:
    res = await db.execute(select(Account).where(Account.trader_code == DEFAULT_TRADER_CODE))
    acct = res.scalar_one_or_none()
    if not acct:
        raise HTTPException(status_code=404, detail="Trader account not found")
    return acct


@router.get("/orders")
async def list_orders(
    status: str = Query(default=""),
    side: str = Query(default=""),
    q: str = Query(default=""),
    db: AsyncSession = Depends(get_db),
):
    acct = await _get_account(db)
    inst_res = await db.execute(select(Instrument))
    currencies = {i.symbol: i.currency for i in inst_res.scalars().all()}

    all_res = await db.execute(
        select(OrderModel)
        .where(OrderModel.account_id == acct.id)
        .order_by(OrderModel.created_at.desc())
    )
    all_orders = all_res.scalars().all()

    # Live counts across full order set for status tabs
    counts = {
        "ALL": len(all_orders),
        "OPEN": sum(1 for o in all_orders if o.status == "OPEN"),
        "PARTIALLY_FILLED": sum(1 for o in all_orders if o.status == "PARTIALLY_FILLED"),
        "FILLED": sum(1 for o in all_orders if o.status == "FILLED"),
        "CANCELLED": sum(1 for o in all_orders if o.status == "CANCELLED"),
    }

    norm_status = status.strip().upper().replace(" ", "_")
    norm_side = side.strip().upper()
    norm_q = q.strip().upper()

    filtered = []
    for o in all_orders:
        if norm_status and norm_status != "ALL" and o.status != norm_status:
            continue
        if norm_side and norm_side != "ALL" and o.side != norm_side:
            continue
        if norm_q and norm_q not in o.symbol.upper() and norm_q not in o.order_id.upper():
            continue
        filtered.append(order_to_dto(o, currencies.get(o.symbol, "USD")))

    return {"orders": filtered, "counts": counts}


@router.post("/orders", status_code=201)
async def create_order(payload: OrderCreateRequest, db: AsyncSession = Depends(get_db)):
    sym = payload.symbol.upper()
    inst = await db.get(Instrument, sym)
    if not inst or inst.instrument_type != "EQUITY":
        raise HTTPException(status_code=404, detail=f"Tradable symbol not found: {sym}")

    acct = await _get_account(db)
    fx = INR_TO_USD if inst.currency == "INR" else 1.0

    # Determine validation price
    if payload.order_type == "LIMIT":
        if payload.limit_price is None or payload.limit_price <= 0:
            raise HTTPException(status_code=400, detail="LIMIT order requires a positive limit_price")
        ref_price = round(float(payload.limit_price), 2)
    else:
        snap_check = matching_engine.get_order_book(sym, depth=5, tick_size=0.01)
        if payload.side == "BUY" and snap_check.best_ask > 0:
            ref_price = snap_check.best_ask
        elif payload.side == "SELL" and snap_check.best_bid > 0:
            ref_price = snap_check.best_bid
        else:
            ref_price = inst.last_price

    est_notional_usd = ref_price * payload.quantity * fx
    est_fee_usd = est_notional_usd * FEE_RATE

    # Pre-trade balance / position checks
    pos_res = await db.execute(
        select(Position).where(Position.account_id == acct.id, Position.symbol == sym)
    )
    pos = pos_res.scalar_one_or_none()

    if payload.side == "BUY":
        required_usd = est_notional_usd + est_fee_usd
        available_usd = acct.cash_balance - acct.reserved_cash
        if required_usd > available_usd + 1e-6:
            raise HTTPException(
                status_code=400,
                detail=f"Insufficient buying power: need ${required_usd:,.2f}, available ${available_usd:,.2f}",
            )
    else:
        held_qty = pos.quantity if pos else 0
        if payload.quantity > held_qty:
            raise HTTPException(
                status_code=400,
                detail=f"Insufficient {sym} position: trying to sell {payload.quantity}, holding {held_qty}",
            )

    order_id = f"ORD-{uuid.uuid4().hex[:6].upper()}"
    exec_price_arg = ref_price if payload.order_type == "LIMIT" else 0.0

    # Route directly into the matching engine (C++20 apex_engine or Python FIFO mirror)
    result = matching_engine.submit_order(
        order_id=order_id,
        user_id=f"ACCT-{acct.id}",
        symbol=sym,
        side=payload.side,
        order_type=payload.order_type,
        price=exec_price_arg,
        quantity=payload.quantity,
    )

    now = datetime.now(timezone.utc)
    exec_qty = int(result.executed_qty)
    rem_qty = int(result.order.remaining_qty)
    avg_fill = round(float(result.avg_fill_price), 2) if exec_qty > 0 else 0.0
    final_status = str(result.order.status)

    order_row = OrderModel(
        order_id=order_id,
        account_id=acct.id,
        symbol=sym,
        side=payload.side,
        order_type=payload.order_type,
        quantity=payload.quantity,
        executed_qty=exec_qty,
        remaining_qty=rem_qty,
        limit_price=ref_price if payload.order_type == "LIMIT" else (avg_fill or ref_price),
        avg_fill_price=avg_fill,
        status=final_status,
        created_at=now,
        updated_at=now,
    )
    db.add(order_row)

    # Persist fills and update account cash & positions
    new_trades_dto = []
    venue = "NSE" if inst.currency == "INR" else "NSDQ"
    for f in result.fills:
        f_qty = int(f.quantity)
        f_px = round(float(f.price), 2)
        f_val = round(f_px * f_qty, 2)
        f_fee = round(f_val * FEE_RATE, 2)
        f_val_usd = f_val * fx
        f_fee_usd = f_fee * fx

        if payload.side == "BUY":
            acct.cash_balance = round(acct.cash_balance - f_val_usd - f_fee_usd, 2)
            if pos is None:
                pos = Position(account_id=acct.id, symbol=sym, quantity=f_qty, avg_cost=f_px)
                db.add(pos)
            else:
                new_q = pos.quantity + f_qty
                pos.avg_cost = round((pos.avg_cost * pos.quantity + f_px * f_qty) / new_q, 2)
                pos.quantity = new_q
        else:
            acct.cash_balance = round(acct.cash_balance + f_val_usd - f_fee_usd, 2)
            if pos is not None:
                pos.quantity = max(0, pos.quantity - f_qty)

        # Update instrument last price from actual trade print
        inst.last_price = f_px
        inst.high_24h = max(inst.high_24h, f_px)
        inst.low_24h = min(inst.low_24h, f_px)
        inst.volume_24h += f_qty

        trade_row = TradeModel(
            trade_id=f"TRD-{uuid.uuid4().hex[:6].upper()}",
            buy_order_id=f.buy_order_id,
            sell_order_id=f.sell_order_id,
            account_id=acct.id,
            symbol=sym,
            side=payload.side,
            execution_price=f_px,
            quantity=f_qty,
            total_value=f_val,
            fee=f_fee,
            venue=venue,
            executed_at=now,
        )
        db.add(trade_row)
        new_trades_dto.append(trade_to_dto(trade_row, inst.currency))

    await db.commit()
    await db.refresh(order_row)

    order_dto = order_to_dto(order_row, inst.currency)

    # Publish real-time updates to Redis / in-memory Pub/Sub & WebSockets
    await event_bus.publish(
        f"channel:orders:{acct.id}",
        {
            "type": "order_update",
            "order": order_dto,
            "trades": new_trades_dto,
            "cash_balance": acct.cash_balance,
        },
    )

    for td in new_trades_dto:
        await event_bus.publish(
            f"channel:trades:{sym}",
            {
                "type": "trade",
                "trade_id": td["trade_id"],
                "symbol": sym,
                "currency": inst.currency,
                "price": td["execution_price"],
                "quantity": td["quantity"],
                "side": td["side"],
                "venue": td["venue"],
                "executed_at": td["executed_at"],
            },
        )

    snap = matching_engine.get_order_book(sym, depth=15, tick_size=0.01)
    snap_dto = snapshot_to_dto(snap, inst.currency, inst.exchange)
    await event_bus.set_json(f"book:{sym}", snap_dto)
    await event_bus.publish(f"channel:book:{sym}", {"type": "orderbook", **snap_dto})

    return {
        "order": order_dto,
        "fills": new_trades_dto,
        "match_latency_us": round(float(result.match_latency_us), 2),
        "cash_balance": acct.cash_balance,
    }


@router.delete("/orders/{order_id}")
async def cancel_single_order(order_id: str, db: AsyncSession = Depends(get_db)):
    acct = await _get_account(db)
    order = await db.get(OrderModel, order_id)
    if not order or order.account_id != acct.id:
        raise HTTPException(status_code=404, detail=f"Order not found: {order_id}")
    if order.status not in ("OPEN", "PARTIALLY_FILLED"):
        raise HTTPException(status_code=400, detail=f"Order {order_id} is already {order.status}")

    matching_engine.cancel_order(order.symbol, order.order_id)
    order.status = "CANCELLED"
    order.remaining_qty = 0
    order.updated_at = datetime.now(timezone.utc)
    await db.commit()

    inst = await db.get(Instrument, order.symbol)
    cur = inst.currency if inst else "USD"
    dto = order_to_dto(order, cur)
    await event_bus.publish(
        f"channel:orders:{acct.id}",
        {"type": "order_update", "order": dto, "cash_balance": acct.cash_balance},
    )
    return {"cancelled": True, "order": dto}


@router.delete("/orders")
async def cancel_all_open_orders(db: AsyncSession = Depends(get_db)):
    acct = await _get_account(db)
    res = await db.execute(
        select(OrderModel).where(
            OrderModel.account_id == acct.id,
            or_(OrderModel.status == "OPEN", OrderModel.status == "PARTIALLY_FILLED"),
        )
    )
    open_orders = res.scalars().all()
    now = datetime.now(timezone.utc)
    cancelled_ids = []
    for o in open_orders:
        matching_engine.cancel_order(o.symbol, o.order_id)
        o.status = "CANCELLED"
        o.remaining_qty = 0
        o.updated_at = now
        cancelled_ids.append(o.order_id)
    await db.commit()

    await event_bus.publish(
        f"channel:orders:{acct.id}",
        {"type": "orders_bulk_cancel", "cancelled_ids": cancelled_ids},
    )
    return {"cancelled_count": len(cancelled_ids), "cancelled_ids": cancelled_ids}
