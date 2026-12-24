from typing import Literal
from pydantic import BaseModel, Field


class OrderCreateRequest(BaseModel):
    symbol: str = Field(..., min_length=1, max_length=24)
    side: Literal["BUY", "SELL"]
    order_type: Literal["LIMIT", "MARKET"]
    quantity: int = Field(..., gt=0, le=1_000_000)
    limit_price: float | None = Field(default=None, ge=0.0)


class InstrumentDTO(BaseModel):
    symbol: str
    name: str
    exchange: str
    currency: str
    instrument_type: str
    last_price: float
    open_price: float
    change: float
    change_pct: float
    high_24h: float
    low_24h: float
    volume_24h: float
    vwap: float
    sparkline: list[float] = []


class DepthLevelDTO(BaseModel):
    price: float
    price_cents: int
    qty: int
    order_count: int
    cumulative_qty: int


class L2SnapshotDTO(BaseModel):
    symbol: str
    currency: str
    exchange: str
    bids: list[DepthLevelDTO]
    asks: list[DepthLevelDTO]
    spread: float
    spread_bps: float
    mid_price: float
    best_bid: float
    best_ask: float
    total_bid_qty: int
    total_ask_qty: int
    bid_pressure_pct: float
    last_latency_us: float
    latency_ms: float
    sequence_id: int
    engine_backend: str


class OrderDTO(BaseModel):
    order_id: str
    symbol: str
    currency: str
    side: str
    order_type: str
    quantity: int
    executed_qty: int
    remaining_qty: int
    limit_price: float
    avg_fill_price: float
    status: str
    created_at: str
    updated_at: str


class TradeDTO(BaseModel):
    trade_id: str
    buy_order_id: str
    sell_order_id: str
    symbol: str
    currency: str
    side: str
    execution_price: float
    quantity: int
    total_value: float
    fee: float
    venue: str
    executed_at: str
