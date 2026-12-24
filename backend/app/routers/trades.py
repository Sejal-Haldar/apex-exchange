from __future__ import annotations

import csv
import io
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import DEFAULT_TRADER_CODE, INR_TO_USD
from app.database import get_db
from app.models.db_models import Account, Instrument, TradeModel
from app.services.serialization import trade_to_dto

router = APIRouter(prefix="/api/v1", tags=["trades"])


async def _query_trades(
    db: AsyncSession,
    range_key: str = "",
    side: str = "",
    q: str = "",
    date_str: str = "",
):
    acct_res = await db.execute(select(Account).where(Account.trader_code == DEFAULT_TRADER_CODE))
    acct = acct_res.scalar_one_or_none()
    if not acct:
        return [], {}

    inst_res = await db.execute(select(Instrument))
    currencies = {i.symbol: i.currency for i in inst_res.scalars().all()}

    res = await db.execute(
        select(TradeModel)
        .where(TradeModel.account_id == acct.id)
        .order_by(TradeModel.executed_at.desc())
    )
    trades = res.scalars().all()

    now = datetime.now(timezone.utc)
    rk = range_key.strip().upper()
    norm_side = side.strip().upper()
    norm_q = q.strip().upper()
    norm_date = date_str.strip()

    filtered = []
    for t in trades:
        ts = t.executed_at
        if ts.tzinfo is None:
            ts = ts.replace(tzinfo=timezone.utc)
        if rk == "TODAY":
            if ts.date() != now.date():
                continue
        elif rk == "7D":
            if ts < now - timedelta(days=7):
                continue
        elif rk == "30D":
            if ts < now - timedelta(days=30):
                continue
        elif rk == "YTD":
            if ts.year != now.year:
                continue

        if norm_date and rk == "":
            if ts.strftime("%Y-%m-%d") != norm_date:
                continue

        if norm_side and norm_side != "ALL" and t.side != norm_side:
            continue

        if norm_q and norm_q not in t.trade_id.upper() and norm_q not in t.symbol.upper():
            continue

        filtered.append(trade_to_dto(t, currencies.get(t.symbol, "USD")))

    total_qty = sum(t["quantity"] for t in filtered)
    gross_value_usd = sum(
        t["total_value"] * (INR_TO_USD if t["currency"] == "INR" else 1.0) for t in filtered
    )
    total_fees_usd = sum(
        t["fee"] * (INR_TO_USD if t["currency"] == "INR" else 1.0) for t in filtered
    )

    summary = {
        "trade_count": len(filtered),
        "total_volume": int(total_qty),
        "gross_value_usd": round(gross_value_usd, 2),
        "total_fees_usd": round(total_fees_usd, 2),
    }
    return filtered, summary


@router.get("/trades")
async def list_trades(
    range: str = Query(default=""),
    side: str = Query(default=""),
    q: str = Query(default=""),
    date: str = Query(default=""),
    db: AsyncSession = Depends(get_db),
):
    trades, summary = await _query_trades(db, range_key=range, side=side, q=q, date_str=date)
    return {"trades": trades, "summary": summary}


@router.get("/trades/export")
async def export_trades_csv(
    range: str = Query(default=""),
    side: str = Query(default=""),
    q: str = Query(default=""),
    date: str = Query(default=""),
    db: AsyncSession = Depends(get_db),
):
    trades, _ = await _query_trades(db, range_key=range, side=side, q=q, date_str=date)
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "Trade ID",
            "Buy Order ID",
            "Sell Order ID",
            "Symbol",
            "Side",
            "Currency",
            "Execution Price",
            "Quantity",
            "Total Value",
            "Fee (2 bps)",
            "Venue",
            "Executed At",
        ]
    )
    for t in trades:
        writer.writerow(
            [
                t["trade_id"],
                t["buy_order_id"],
                t["sell_order_id"],
                t["symbol"],
                t["side"],
                t["currency"],
                f"{t['execution_price']:.2f}",
                t["quantity"],
                f"{t['total_value']:.2f}",
                f"{t['fee']:.2f}",
                t["venue"],
                t["executed_at"],
            ]
        )
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="apex_trade_history.csv"'},
    )
