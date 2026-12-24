from __future__ import annotations

import json
import random
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import DEFAULT_TRADER_CODE
from app.models.db_models import (
    Account,
    Candle,
    Instrument,
    OrderModel,
    Position,
    TradeModel,
)


SEED_INDICES = [
    {
        "symbol": "NIFTY 50",
        "name": "NSE Nifty 50 Index",
        "exchange": "NSE",
        "currency": "INR",
        "last_price": 24812.40,
        "open_price": 24669.32,
        "high_24h": 24865.10,
        "low_24h": 24610.25,
        "volume_24h": 312_000_000,
        "vwap": 24758.00,
        "sparkline": [24670, 24695, 24680, 24745, 24725, 24780, 24772, 24812],
    },
    {
        "symbol": "SENSEX",
        "name": "BSE Sensex 30",
        "exchange": "BSE",
        "currency": "INR",
        "last_price": 81420.15,
        "open_price": 81007.01,
        "high_24h": 81580.00,
        "low_24h": 80890.50,
        "volume_24h": 195_000_000,
        "vwap": 81260.40,
        "sparkline": [81010, 80985, 81120, 81095, 81260, 81235, 81365, 81420],
    },
    {
        "symbol": "NASDAQ",
        "name": "NASDAQ Composite",
        "exchange": "NASDAQ",
        "currency": "USD",
        "last_price": 19642.80,
        "open_price": 19727.63,
        "high_24h": 19765.00,
        "low_24h": 19612.40,
        "volume_24h": 4_820_000_000,
        "vwap": 19684.50,
        "sparkline": [19728, 19712, 19720, 19688, 19694, 19665, 19670, 19643],
    },
    {
        "symbol": "S&P 500",
        "name": "S&P 500 Index",
        "exchange": "NYSE",
        "currency": "USD",
        "last_price": 6048.25,
        "open_price": 6029.56,
        "high_24h": 6058.90,
        "low_24h": 6021.10,
        "volume_24h": 3_410_000_000,
        "vwap": 6040.80,
        "sparkline": [6030, 6034, 6032, 6038, 6044, 6042, 6046, 6048],
    },
]

SEED_EQUITIES = [
    {
        "symbol": "NVDA",
        "name": "NVIDIA Corp.",
        "exchange": "NASDAQ",
        "currency": "USD",
        "last_price": 138.45,
        "open_price": 135.55,
        "high_24h": 139.20,
        "low_24h": 134.95,
        "volume_24h": 48_200_000,
        "vwap": 137.82,
    },
    {
        "symbol": "AAPL",
        "name": "Apple Inc.",
        "exchange": "NASDAQ",
        "currency": "USD",
        "last_price": 234.10,
        "open_price": 231.37,
        "high_24h": 235.40,
        "low_24h": 231.05,
        "volume_24h": 42_840_000,
        "vwap": 233.42,
    },
    {
        "symbol": "MSFT",
        "name": "Microsoft Corp.",
        "exchange": "NASDAQ",
        "currency": "USD",
        "last_price": 438.12,
        "open_price": 440.30,
        "high_24h": 441.50,
        "low_24h": 436.80,
        "volume_24h": 19_400_000,
        "vwap": 438.95,
    },
    {
        "symbol": "AMZN",
        "name": "Amazon.com",
        "exchange": "NASDAQ",
        "currency": "USD",
        "last_price": 224.80,
        "open_price": 222.93,
        "high_24h": 225.90,
        "low_24h": 222.10,
        "volume_24h": 28_700_000,
        "vwap": 224.15,
    },
    {
        "symbol": "GOOGL",
        "name": "Alphabet Inc.",
        "exchange": "NASDAQ",
        "currency": "USD",
        "last_price": 194.25,
        "open_price": 194.87,
        "high_24h": 196.10,
        "low_24h": 193.50,
        "volume_24h": 22_300_000,
        "vwap": 194.68,
    },
    {
        "symbol": "META",
        "name": "Meta Platforms",
        "exchange": "NASDAQ",
        "currency": "USD",
        "last_price": 602.40,
        "open_price": 593.96,
        "high_24h": 604.80,
        "low_24h": 592.40,
        "volume_24h": 15_600_000,
        "vwap": 599.20,
    },
    {
        "symbol": "TSLA",
        "name": "Tesla Inc.",
        "exchange": "NASDAQ",
        "currency": "USD",
        "last_price": 421.65,
        "open_price": 426.55,
        "high_24h": 428.90,
        "low_24h": 419.20,
        "volume_24h": 64_500_000,
        "vwap": 423.40,
    },
    {
        "symbol": "RELIANCE",
        "name": "Reliance Ind.",
        "exchange": "NSE",
        "currency": "INR",
        "last_price": 1248.60,
        "open_price": 1234.40,
        "high_24h": 1254.00,
        "low_24h": 1231.50,
        "volume_24h": 11_800_000,
        "vwap": 1244.10,
    },
    {
        "symbol": "TCS",
        "name": "Tata Consultancy",
        "exchange": "NSE",
        "currency": "INR",
        "last_price": 4162.30,
        "open_price": 4180.70,
        "high_24h": 4195.00,
        "low_24h": 4148.00,
        "volume_24h": 2_900_000,
        "vwap": 4168.40,
    },
    {
        "symbol": "HDFCBANK",
        "name": "HDFC Bank Ltd.",
        "exchange": "NSE",
        "currency": "INR",
        "last_price": 1794.55,
        "open_price": 1772.45,
        "high_24h": 1802.00,
        "low_24h": 1770.10,
        "volume_24h": 14_100_000,
        "vwap": 1788.90,
    },
]

SEED_POSITIONS = [
    ("NVDA", 3041, 112.40),
    ("AAPL", 1400, 198.60),
    ("MSFT", 629, 382.15),
    ("RELIANCE", 13050, 1092.00),
]


def _generate_candles(
    symbol: str,
    timeframe: str,
    open_price: float,
    last_price: float,
    now_ts: int,
) -> list[Candle]:
    rng = random.Random(f"{symbol}:{timeframe}")
    tf_cfg = {
        "1D": (60, 300),        # 60 bars x 5m
        "1W": (56, 3600),       # 56 bars x 1h
        "1M": (30, 86400),      # 30 bars x 1d
        "3M": (65, 86400),      # 65 bars x 1d
        "1Y": (90, 86400 * 3),  # 90 bars x 3d
    }
    count, step_sec = tf_cfg[timeframe]
    start_price = open_price if timeframe == "1D" else last_price * rng.uniform(0.76, 0.96)
    if timeframe == "1Y":
        start_price = last_price * rng.uniform(0.58, 0.85)

    vol_scale = {"1D": 0.004, "1W": 0.009, "1M": 0.018, "3M": 0.024, "1Y": 0.032}[timeframe]
    candles: list[Candle] = []
    price = start_price
    end_aligned = (now_ts // step_sec) * step_sec

    for i in range(count):
        t = end_aligned - (count - 1 - i) * step_sec
        progress = (i + 1) / count
        target = start_price + (last_price - start_price) * progress
        drift = (target - price) * 0.35
        shock = rng.gauss(0, price * vol_scale)
        o = price
        c = max(1.0, o + drift + shock)
        if i == count - 1:
            c = last_price
        spread = max(abs(c - o) * rng.uniform(0.35, 1.15), price * vol_scale * 0.5)
        h = max(o, c) + spread * rng.uniform(0.3, 0.9)
        l = max(0.5, min(o, c) - spread * rng.uniform(0.3, 0.9))
        base_vol = rng.uniform(300_000, 1_400_000) * (1.0 + abs(c - o) / max(1.0, o) * 40.0)
        candles.append(
            Candle(
                symbol=symbol,
                timeframe=timeframe,
                timestamp=int(t),
                open=round(o, 2),
                high=round(h, 2),
                low=round(l, 2),
                close=round(c, 2),
                volume=round(base_vol, 0),
            )
        )
        price = c

    return candles


async def seed_database(session: AsyncSession) -> None:
    existing_acct = await session.execute(
        select(Account).where(Account.trader_code == DEFAULT_TRADER_CODE)
    )
    account = existing_acct.scalar_one_or_none()
    if account is None:
        account = Account(
            trader_code=DEFAULT_TRADER_CODE,
            cash_balance=264012.00,
            reserved_cash=0.0,
        )
        session.add(account)
        await session.flush()

    # Seed Instruments (Indices + Equities)
    existing_syms = {
        row[0] for row in (await session.execute(select(Instrument.symbol))).all()
    }

    for idx in SEED_INDICES:
        if idx["symbol"] not in existing_syms:
            session.add(
                Instrument(
                    symbol=idx["symbol"],
                    name=idx["name"],
                    exchange=idx["exchange"],
                    currency=idx["currency"],
                    instrument_type="INDEX",
                    last_price=idx["last_price"],
                    open_price=idx["open_price"],
                    high_24h=idx["high_24h"],
                    low_24h=idx["low_24h"],
                    volume_24h=idx["volume_24h"],
                    vwap=idx["vwap"],
                    sparkline_json=json.dumps(idx["sparkline"]),
                )
            )

    for eq in SEED_EQUITIES:
        if eq["symbol"] not in existing_syms:
            session.add(
                Instrument(
                    symbol=eq["symbol"],
                    name=eq["name"],
                    exchange=eq["exchange"],
                    currency=eq["currency"],
                    instrument_type="EQUITY",
                    last_price=eq["last_price"],
                    open_price=eq["open_price"],
                    high_24h=eq["high_24h"],
                    low_24h=eq["low_24h"],
                    volume_24h=eq["volume_24h"],
                    vwap=eq["vwap"],
                    sparkline_json="[]",
                )
            )

    await session.flush()

    # Seed Positions
    existing_pos = {
        row[0]
        for row in (
            await session.execute(
                select(Position.symbol).where(Position.account_id == account.id)
            )
        ).all()
    }
    for sym, qty, avg_cost in SEED_POSITIONS:
        if sym not in existing_pos:
            session.add(
                Position(
                    account_id=account.id,
                    symbol=sym,
                    quantity=qty,
                    avg_cost=avg_cost,
                )
            )

    # Seed Orders matching my_orders.html / trading_terminal.html
    existing_orders = (await session.execute(select(OrderModel.order_id))).all()
    now = datetime.now(timezone.utc)
    if not existing_orders:
        seed_orders = [
            ("ORD-904821", "AAPL", "BUY", "LIMIT", 250, 0, 250, 233.50, 0.0, "OPEN", 10),
            ("ORD-904819", "NVDA", "SELL", "LIMIT", 400, 0, 400, 139.80, 0.0, "OPEN", 15),
            ("ORD-904812", "MSFT", "BUY", "LIMIT", 500, 200, 300, 437.50, 437.48, "PARTIALLY_FILLED", 22),
            ("ORD-904808", "RELIANCE", "BUY", "LIMIT", 1200, 0, 1200, 1245.00, 0.0, "OPEN", 34),
            ("ORD-904799", "TSLA", "SELL", "LIMIT", 150, 90, 60, 422.50, 422.55, "PARTIALLY_FILLED", 45),
            ("ORD-904785", "NVDA", "BUY", "MARKET", 450, 450, 0, 138.20, 138.20, "FILLED", 62),
            ("ORD-904771", "MSFT", "SELL", "LIMIT", 120, 120, 0, 438.90, 438.90, "FILLED", 78),
            ("ORD-904760", "GOOGL", "BUY", "LIMIT", 300, 0, 0, 192.00, 0.0, "CANCELLED", 95),
            ("ORD-904744", "AAPL", "BUY", "LIMIT", 200, 200, 0, 233.85, 233.85, "FILLED", 120),
            ("ORD-904729", "HDFCBANK", "BUY", "MARKET", 800, 800, 0, 1792.10, 1792.10, "FILLED", 155),
            ("ORD-904711", "AMZN", "SELL", "LIMIT", 180, 0, 0, 228.00, 0.0, "CANCELLED", 180),
        ]
        for oid, sym, side, otype, qty, exq, rem, lpx, afp, st, mins_ago in seed_orders:
            ts = now - timedelta(minutes=mins_ago)
            session.add(
                OrderModel(
                    order_id=oid,
                    account_id=account.id,
                    symbol=sym,
                    side=side,
                    order_type=otype,
                    quantity=qty,
                    executed_qty=exq,
                    remaining_qty=rem,
                    limit_price=lpx,
                    avg_fill_price=afp,
                    status=st,
                    created_at=ts,
                    updated_at=ts,
                )
            )

    # Seed Trades matching trade_history.html (plus older rows for 7D/30D/YTD filter ranges)
    existing_trades = (await session.execute(select(TradeModel.trade_id))).all()
    if not existing_trades:
        seed_trades = [
            ("TRD-774102", "ORD-904785", "MM-104", "NVDA", "BUY", 138.45, 1200, "NSDQ", 0, 12),
            ("TRD-774098", "MM-118", "ORD-904771", "MSFT", "SELL", 438.90, 450, "ARCA", 0, 24),
            ("TRD-774091", "ORD-904744", "MM-122", "AAPL", "BUY", 234.10, 800, "NSDQ", 0, 38),
            ("TRD-774084", "ORD-904731", "MM-131", "RELIANCE", "BUY", 1248.60, 2400, "NSE", 0, 56),
            ("TRD-774079", "MM-140", "ORD-904799", "TSLA", "SELL", 421.65, 310, "BATS", 0, 82),
            ("TRD-774072", "ORD-904718", "MM-155", "META", "BUY", 602.40, 250, "IEX", 0, 118),
            ("TRD-774065", "MM-162", "ORD-904708", "TCS", "SELL", 4162.30, 600, "NSE", 0, 152),
            ("TRD-774058", "ORD-904692", "MM-173", "AMZN", "BUY", 224.80, 500, "EDGX", 0, 198),
            ("TRD-774049", "ORD-904729", "MM-181", "HDFCBANK", "BUY", 1794.55, 1500, "NSE", 0, 240),
            ("TRD-774041", "MM-194", "ORD-904677", "GOOGL", "SELL", 194.25, 750, "NSDQ", 0, 290),
            # Historical (7D, 30D, YTD)
            ("TRD-773910", "ORD-904102", "MM-201", "NVDA", "BUY", 132.80, 600, "NSDQ", 3, 120),
            ("TRD-773842", "MM-215", "ORD-903981", "AAPL", "SELL", 229.40, 400, "ARCA", 5, 240),
            ("TRD-773601", "ORD-903512", "MM-228", "MSFT", "BUY", 425.60, 200, "BATS", 14, 180),
            ("TRD-773120", "ORD-902884", "MM-241", "RELIANCE", "BUY", 1180.25, 1000, "NSE", 45, 90),
        ]
        for tid, boid, soid, sym, side, px, qty, venue, days_ago, mins_ago in seed_trades:
            val = round(px * qty, 2)
            fee = round(val * 0.0002, 2)
            ts = now - timedelta(days=days_ago, minutes=mins_ago)
            session.add(
                TradeModel(
                    trade_id=tid,
                    buy_order_id=boid,
                    sell_order_id=soid,
                    account_id=account.id,
                    symbol=sym,
                    side=side,
                    execution_price=px,
                    quantity=qty,
                    total_value=val,
                    fee=fee,
                    venue=venue,
                    executed_at=ts,
                )
            )

    # Seed Candles for all equities across all timeframes
    existing_candles = (await session.execute(select(Candle.id).limit(1))).first()
    if existing_candles is None:
        now_ts = int(now.timestamp())
        for eq in SEED_EQUITIES:
            for tf in ("1D", "1W", "1M", "3M", "1Y"):
                bars = _generate_candles(
                    eq["symbol"], tf, eq["open_price"], eq["last_price"], now_ts
                )
                session.add_all(bars)

    await session.commit()
