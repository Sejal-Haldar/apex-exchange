from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.db_models import Candle, Instrument
from app.services.engine_adapter import matching_engine
from app.services.serialization import instrument_to_dto, snapshot_to_dto

router = APIRouter(prefix="/api/v1", tags=["market"])


@router.get("/market/indices")
async def get_indices(db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(Instrument).where(Instrument.instrument_type == "INDEX")
    )
    rows = result.scalars().all()
    order = {"NIFTY 50": 0, "SENSEX": 1, "NASDAQ": 2, "S&P 500": 3}
    rows_sorted = sorted(rows, key=lambda r: order.get(r.symbol, 99))
    return {"indices": [instrument_to_dto(r) for r in rows_sorted]}


@router.get("/market/watchlist")
async def get_watchlist(db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(Instrument).where(Instrument.instrument_type == "EQUITY")
    )
    rows = result.scalars().all()
    order = {
        "NVDA": 0,
        "AAPL": 1,
        "MSFT": 2,
        "AMZN": 3,
        "GOOGL": 4,
        "META": 5,
        "TSLA": 6,
        "RELIANCE": 7,
        "TCS": 8,
        "HDFCBANK": 9,
    }
    rows_sorted = sorted(rows, key=lambda r: order.get(r.symbol, 99))
    return {"instruments": [instrument_to_dto(r) for r in rows_sorted]}


@router.get("/market/candles/{symbol}")
async def get_candles(
    symbol: str,
    tf: str = Query(default="1D", pattern="^(1D|1W|1M|3M|1Y)$"),
    db: AsyncSession = Depends(get_db),
):
    sym = symbol.upper()
    inst = await db.get(Instrument, sym)
    if not inst:
        raise HTTPException(status_code=404, detail=f"Unknown symbol: {sym}")

    res = await db.execute(
        select(Candle)
        .where(Candle.symbol == sym, Candle.timeframe == tf)
        .order_by(Candle.timestamp.asc())
    )
    bars = res.scalars().all()
    # Keep final candle close synced to live last_price
    payload = [
        {
            "time": int(b.timestamp),
            "open": round(b.open, 2),
            "high": round(b.high, 2),
            "low": round(b.low, 2),
            "close": round(b.close, 2),
            "volume": round(b.volume, 0),
        }
        for b in bars
    ]
    if payload:
        payload[-1]["close"] = round(inst.last_price, 2)
        payload[-1]["high"] = max(payload[-1]["high"], round(inst.last_price, 2))
        payload[-1]["low"] = min(payload[-1]["low"], round(inst.last_price, 2))

    return {
        "symbol": sym,
        "timeframe": tf,
        "instrument": instrument_to_dto(inst),
        "candles": payload,
    }


@router.get("/orderbook/{symbol}")
async def get_orderbook(
    symbol: str,
    tick: float = Query(default=0.01, gt=0.0, le=10.0),
    depth: int = Query(default=15, ge=1, le=50),
    db: AsyncSession = Depends(get_db),
):
    sym = symbol.upper()
    inst = await db.get(Instrument, sym)
    if not inst:
        raise HTTPException(status_code=404, detail=f"Unknown symbol: {sym}")
    snap = matching_engine.get_order_book(sym, depth=depth, tick_size=tick)
    return snapshot_to_dto(snap, inst.currency, inst.exchange)
