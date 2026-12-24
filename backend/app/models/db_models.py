from datetime import datetime, timezone
from sqlalchemy import (
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column
from app.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Account(Base):
    __tablename__ = "accounts"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    trader_code: Mapped[str] = mapped_column(String(32), unique=True, index=True, nullable=False)
    cash_balance: Mapped[float] = mapped_column(Float, nullable=False, default=264012.00)
    reserved_cash: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Instrument(Base):
    __tablename__ = "instruments"

    symbol: Mapped[str] = mapped_column(String(24), primary_key=True)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    exchange: Mapped[str] = mapped_column(String(24), nullable=False)
    currency: Mapped[str] = mapped_column(String(8), nullable=False, default="USD")
    instrument_type: Mapped[str] = mapped_column(String(16), nullable=False, default="EQUITY")
    last_price: Mapped[float] = mapped_column(Float, nullable=False)
    open_price: Mapped[float] = mapped_column(Float, nullable=False)
    high_24h: Mapped[float] = mapped_column(Float, nullable=False)
    low_24h: Mapped[float] = mapped_column(Float, nullable=False)
    volume_24h: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    vwap: Mapped[float] = mapped_column(Float, nullable=False)
    sparkline_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")


class OrderModel(Base):
    __tablename__ = "orders"

    order_id: Mapped[str] = mapped_column(String(32), primary_key=True)
    account_id: Mapped[int] = mapped_column(Integer, ForeignKey("accounts.id"), index=True, nullable=False)
    symbol: Mapped[str] = mapped_column(String(24), ForeignKey("instruments.symbol"), index=True, nullable=False)
    side: Mapped[str] = mapped_column(String(8), nullable=False)        # BUY / SELL
    order_type: Mapped[str] = mapped_column(String(12), nullable=False) # LIMIT / MARKET
    quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    executed_qty: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    remaining_qty: Mapped[int] = mapped_column(Integer, nullable=False)
    limit_price: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    avg_fill_price: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    status: Mapped[str] = mapped_column(String(24), index=True, nullable=False) # OPEN / PARTIALLY_FILLED / FILLED / CANCELLED
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class TradeModel(Base):
    __tablename__ = "trades"

    trade_id: Mapped[str] = mapped_column(String(32), primary_key=True)
    buy_order_id: Mapped[str] = mapped_column(String(32), nullable=False)
    sell_order_id: Mapped[str] = mapped_column(String(32), nullable=False)
    account_id: Mapped[int | None] = mapped_column(Integer, ForeignKey("accounts.id"), index=True, nullable=True)
    symbol: Mapped[str] = mapped_column(String(24), ForeignKey("instruments.symbol"), index=True, nullable=False)
    side: Mapped[str] = mapped_column(String(8), nullable=False)
    execution_price: Mapped[float] = mapped_column(Float, nullable=False)
    quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    total_value: Mapped[float] = mapped_column(Float, nullable=False)
    fee: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    venue: Mapped[str] = mapped_column(String(16), nullable=False, default="NSDQ")
    executed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)


class Position(Base):
    __tablename__ = "positions"
    __table_args__ = (UniqueConstraint("account_id", "symbol", name="uq_account_symbol"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    account_id: Mapped[int] = mapped_column(Integer, ForeignKey("accounts.id"), index=True, nullable=False)
    symbol: Mapped[str] = mapped_column(String(24), ForeignKey("instruments.symbol"), index=True, nullable=False)
    quantity: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    avg_cost: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)


class Candle(Base):
    __tablename__ = "candles"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    symbol: Mapped[str] = mapped_column(String(24), ForeignKey("instruments.symbol"), index=True, nullable=False)
    timeframe: Mapped[str] = mapped_column(String(8), index=True, nullable=False)
    timestamp: Mapped[int] = mapped_column(Integer, index=True, nullable=False)  # Unix seconds
    open: Mapped[float] = mapped_column(Float, nullable=False)
    high: Mapped[float] = mapped_column(Float, nullable=False)
    low: Mapped[float] = mapped_column(Float, nullable=False)
    close: Mapped[float] = mapped_column(Float, nullable=False)
    volume: Mapped[float] = mapped_column(Float, nullable=False)
