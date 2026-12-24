"""
Background institutional market-maker / liquidity simulator.
1. Seeds realistic 15-level L2 depth for all equity instruments in the matching engine on startup.
2. Periodically injects limit & market orders every 500–1400ms so prices, depth bars,
   spreads, Time & Sales, and resting TRADER-04 limit orders update live over WebSockets.
"""

from __future__ import annotations

import asyncio
import logging
import random
import time
import uuid
from datetime import datetime, timezone
from typing import Dict

from sqlalchemy import select

from app.config import BOT_MAX_INTERVAL_MS, BOT_MIN_INTERVAL_MS, FEE_RATE, INR_TO_USD
from app.database import AsyncSessionLocal
from app.models.db_models import Account, Instrument, OrderModel, Position, TradeModel
from app.services.engine_adapter import matching_engine
from app.services.pubsub import event_bus
from app.services.serialization import instrument_to_dto, order_to_dto, snapshot_to_dto, trade_to_dto
from app.services.ws_manager import ws_manager

logger = logging.getLogger("apex.bot")

VENUES_US = ["NSDQ", "ARCA", "BATS", "IEX", "EDGX"]
VENUES_IN = ["NSE", "BSE"]


class LiquidityBot:
    def __init__(self) -> None:
        self._running = False
        self._task: asyncio.Task | None = None
        self._hb_task: asyncio.Task | None = None
        self._instruments: Dict[str, dict] = {}
        self._seq = 0
        self._rng = random.Random(42)

    def _next_mm_id(self) -> str:
        self._seq += 1
        return f"MM-{self._seq:07d}"

    def _tick_for(self, symbol: str, price: float) -> float:
        if price >= 2000:
            return 0.10
        if price >= 1000:
            return 0.05
        return 0.01

    async def seed_books(self) -> None:
        async with AsyncSessionLocal() as session:
            result = await session.execute(
                select(Instrument).where(Instrument.instrument_type == "EQUITY")
            )
            equities = result.scalars().all()
            self._instruments = {
                eq.symbol: {
                    "symbol": eq.symbol,
                    "name": eq.name,
                    "exchange": eq.exchange,
                    "currency": eq.currency,
                    "last_price": eq.last_price,
                    "open_price": eq.open_price,
                    "high_24h": eq.high_24h,
                    "low_24h": eq.low_24h,
                    "volume_24h": eq.volume_24h,
                    "vwap": eq.vwap,
                }
                for eq in equities
            }

            # Also seed any currently OPEN / PARTIALLY_FILLED user orders back into engine
            open_orders_res = await session.execute(
                select(OrderModel).where(OrderModel.status.in_(["OPEN", "PARTIALLY_FILLED"]))
            )
            open_orders = open_orders_res.scalars().all()

        # Seed 16 realistic institutional levels on both sides around last_price
        for sym, meta in self._instruments.items():
            matching_engine.reset_symbol(sym)
            mid = float(meta["last_price"])
            step = self._tick_for(sym, mid)
            base_bid = round(mid - step, 2)
            base_ask = round(mid + step, 2)
            for lvl in range(16):
                bid_px = round(max(0.01, base_bid - lvl * step), 2)
                ask_px = round(base_ask + lvl * step, 2)
                n_bid = self._rng.randint(2, 5)
                n_ask = self._rng.randint(2, 5)
                for _ in range(n_bid):
                    qty = self._rng.randint(250, 850)
                    matching_engine.submit_order(
                        self._next_mm_id(), "MM-DESK", sym, "BUY", "LIMIT", bid_px, qty
                    )
                for _ in range(n_ask):
                    qty = self._rng.randint(200, 780)
                    matching_engine.submit_order(
                        self._next_mm_id(), "MM-DESK", sym, "SELL", "LIMIT", ask_px, qty
                    )

            snap = matching_engine.get_order_book(sym, depth=15, tick_size=0.01)
            dto = snapshot_to_dto(snap, meta["currency"], meta["exchange"])
            await event_bus.set_json(f"book:{sym}", dto)

        # Re-rest existing user open orders without crossing seeded market-maker quotes
        for uo in open_orders:
            meta = self._instruments.get(uo.symbol)
            if not meta:
                continue
            if uo.side == "BUY" and uo.limit_price >= meta["last_price"]:
                continue
            if uo.side == "SELL" and uo.limit_price <= meta["last_price"]:
                continue
            matching_engine.submit_order(
                uo.order_id,
                f"ACCT-{uo.account_id}",
                uo.symbol,
                uo.side,
                "LIMIT",
                uo.limit_price,
                uo.remaining_qty,
            )

        logger.info("Seeded L2 order books for %d equity instruments.", len(self._instruments))

    async def start(self) -> None:
        if self._running:
            return
        self._running = True
        self._task = asyncio.create_task(self._loop())
        self._hb_task = asyncio.create_task(self._heartbeat_loop())

    async def stop(self) -> None:
        self._running = False
        for t in (self._task, self._hb_task):
            if t:
                t.cancel()
                try:
                    await t
                except asyncio.CancelledError:
                    pass

    async def _heartbeat_loop(self) -> None:
        while self._running:
            try:
                await asyncio.sleep(2.0)
                stats = matching_engine.get_stats("AAPL")
                lat_ms = max(0.05, min(4.8, (stats.last_latency_us / 1000.0) + self._rng.uniform(0.35, 1.45)))
                await ws_manager.broadcast_heartbeat(lat_ms)
            except asyncio.CancelledError:
                break
            except Exception as exc:
                logger.debug("Heartbeat error: %s", exc)

    async def _loop(self) -> None:
        symbols = list(self._instruments.keys())
        if not symbols:
            return
        while self._running:
            try:
                delay = self._rng.randint(BOT_MIN_INTERVAL_MS, BOT_MAX_INTERVAL_MS) / 1000.0
                await asyncio.sleep(delay)

                sym = self._rng.choice(symbols)
                meta = self._instruments[sym]
                step = self._tick_for(sym, meta["last_price"])
                snap = matching_engine.get_order_book(sym, depth=15, tick_size=0.01)

                # Replenish depth if thin
                if len(snap.bids) < 10 or len(snap.asks) < 10:
                    mid = meta["last_price"]
                    for lvl in range(1, 14):
                        bpx = round(max(0.01, mid - lvl * step), 2)
                        apx = round(mid + lvl * step, 2)
                        matching_engine.submit_order(
                            self._next_mm_id(), "MM-DESK", sym, "BUY", "LIMIT", bpx, self._rng.randint(250, 750)
                        )
                        matching_engine.submit_order(
                            self._next_mm_id(), "MM-DESK", sym, "SELL", "LIMIT", apx, self._rng.randint(250, 750)
                        )

                # Choose action: 55% passive limit quote, 45% aggressive trade sweep
                side = self._rng.choice(["BUY", "SELL"])
                venues = VENUES_IN if meta["currency"] == "INR" else VENUES_US
                venue = self._rng.choice(venues)
                now_iso = datetime.now(timezone.utc).isoformat()

                if self._rng.random() < 0.55:
                    lvl_offset = self._rng.randint(0, 6) * step
                    px = (
                        round(max(0.01, meta["last_price"] - step - lvl_offset), 2)
                        if side == "BUY"
                        else round(meta["last_price"] + step + lvl_offset, 2)
                    )
                    qty = self._rng.randint(150, 1200)
                    res = matching_engine.submit_order(
                        self._next_mm_id(), "MM-DESK", sym, side, "LIMIT", px, qty
                    )
                else:
                    qty = self._rng.randint(80, 750)
                    res = matching_engine.submit_order(
                        self._next_mm_id(), "MM-DESK", sym, side, "MARKET", 0.0, qty
                    )

                fills = list(res.fills)
                if fills:
                    last_fill = fills[-1]
                    new_price = round(float(last_fill.price), 2)
                    # Keep simulated drift bounded around open price (±6%)
                    anchor = meta["open_price"]
                    if abs(new_price - anchor) / anchor <= 0.06:
                        meta["last_price"] = new_price
                        meta["high_24h"] = max(meta["high_24h"], new_price)
                        meta["low_24h"] = min(meta["low_24h"], new_price)
                        meta["volume_24h"] += sum(int(f.quantity) for f in fills)
                        meta["vwap"] = round(meta["vwap"] * 0.992 + new_price * 0.008, 2)

                        async with AsyncSessionLocal() as session:
                            inst = await session.get(Instrument, sym)
                            if inst:
                                inst.last_price = meta["last_price"]
                                inst.high_24h = meta["high_24h"]
                                inst.low_24h = meta["low_24h"]
                                inst.volume_24h = meta["volume_24h"]
                                inst.vwap = meta["vwap"]
                                await session.commit()

                    # Check if any fill matched a resting TRADER-04 order
                    user_fills = [
                        f for f in fills
                        if f.buyer_user_id.startswith("ACCT-") or f.seller_user_id.startswith("ACCT-")
                    ]
                    if user_fills:
                        await self._settle_user_fills(user_fills, meta["currency"], venue)

                    # Publish live Time & Sales tick
                    for f in fills[-2:]:
                        trade_evt = {
                            "type": "trade",
                            "trade_id": f"TRD-{uuid.uuid4().hex[:6].upper()}",
                            "symbol": sym,
                            "currency": meta["currency"],
                            "price": round(float(f.price), 2),
                            "quantity": int(f.quantity),
                            "side": f.aggressor_side,
                            "venue": venue,
                            "executed_at": now_iso,
                        }
                        await event_bus.publish(f"channel:trades:{sym}", trade_evt)

                    # Publish ticker update
                    change = meta["last_price"] - meta["open_price"]
                    change_pct = (change / meta["open_price"] * 100.0) if meta["open_price"] > 0 else 0.0
                    ticker_evt = {
                        "type": "ticker",
                        "symbol": sym,
                        "currency": meta["currency"],
                        "last_price": round(meta["last_price"], 2),
                        "open_price": round(meta["open_price"], 2),
                        "change": round(change, 2),
                        "change_pct": round(change_pct, 2),
                        "high_24h": round(meta["high_24h"], 2),
                        "low_24h": round(meta["low_24h"], 2),
                        "volume_24h": round(meta["volume_24h"], 2),
                        "vwap": round(meta["vwap"], 2),
                        "ts": time.time(),
                    }
                    await event_bus.set_json(f"ticker:{sym}", ticker_evt)
                    await event_bus.publish("channel:tickers", ticker_evt)

                # Refresh & publish L2 snapshot
                new_snap = matching_engine.get_order_book(sym, depth=15, tick_size=0.01)
                snap_dto = snapshot_to_dto(new_snap, meta["currency"], meta["exchange"])
                await event_bus.set_json(f"book:{sym}", snap_dto)
                await event_bus.publish(f"channel:book:{sym}", {"type": "orderbook", **snap_dto})

            except asyncio.CancelledError:
                break
            except Exception as exc:
                logger.debug("LiquidityBot iteration error: %s", exc)

    async def _settle_user_fills(self, fills: list, currency: str, venue: str) -> None:
        fx = INR_TO_USD if currency == "INR" else 1.0
        async with AsyncSessionLocal() as session:
            for f in fills:
                is_buyer_user = f.buyer_user_id.startswith("ACCT-")
                user_order_id = f.buy_order_id if is_buyer_user else f.sell_order_id
                user_side = "BUY" if is_buyer_user else "SELL"
                order = await session.get(OrderModel, user_order_id)
                if not order:
                    continue
                acct = await session.get(Account, order.account_id)
                if not acct:
                    continue

                qty = int(f.quantity)
                px = round(float(f.price), 2)
                val = round(px * qty, 2)
                fee = round(val * FEE_RATE, 2)
                val_usd = val * fx
                fee_usd = fee * fx

                prev_exec = order.executed_qty
                order.executed_qty += qty
                order.remaining_qty = max(0, order.quantity - order.executed_qty)
                if order.executed_qty > 0:
                    order.avg_fill_price = round(
                        (order.avg_fill_price * prev_exec + px * qty) / order.executed_qty, 2
                    )
                order.status = "FILLED" if order.remaining_qty == 0 else "PARTIALLY_FILLED"

                if user_side == "BUY":
                    acct.cash_balance = round(acct.cash_balance - val_usd - fee_usd, 2)
                else:
                    acct.cash_balance = round(acct.cash_balance + val_usd - fee_usd, 2)

                pos_res = await session.execute(
                    select(Position).where(
                        Position.account_id == acct.id, Position.symbol == order.symbol
                    )
                )
                pos = pos_res.scalar_one_or_none()
                if user_side == "BUY":
                    if pos is None:
                        pos = Position(account_id=acct.id, symbol=order.symbol, quantity=qty, avg_cost=px)
                        session.add(pos)
                    else:
                        new_qty = pos.quantity + qty
                        pos.avg_cost = round((pos.avg_cost * pos.quantity + px * qty) / new_qty, 2)
                        pos.quantity = new_qty
                else:
                    if pos is not None:
                        pos.quantity = max(0, pos.quantity - qty)

                trade = TradeModel(
                    trade_id=f"TRD-{uuid.uuid4().hex[:6].upper()}",
                    buy_order_id=f.buy_order_id,
                    sell_order_id=f.sell_order_id,
                    account_id=acct.id,
                    symbol=order.symbol,
                    side=user_side,
                    execution_price=px,
                    quantity=qty,
                    total_value=val,
                    fee=fee,
                    venue=venue,
                    executed_at=datetime.now(timezone.utc),
                )
                session.add(trade)
                await session.commit()

                await event_bus.publish(
                    f"channel:orders:{acct.id}",
                    {
                        "type": "order_update",
                        "order": order_to_dto(order, currency),
                        "trade": trade_to_dto(trade, currency),
                        "cash_balance": acct.cash_balance,
                    },
                )


liquidity_bot = LiquidityBot()
