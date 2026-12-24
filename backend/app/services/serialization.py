from __future__ import annotations

import json
from typing import Any, Dict

from app.models.db_models import Instrument, OrderModel, TradeModel
from app.services.engine_adapter import ENGINE_BACKEND


def instrument_to_dto(inst: Instrument) -> Dict[str, Any]:
    change = inst.last_price - inst.open_price
    change_pct = (change / inst.open_price * 100.0) if inst.open_price > 0 else 0.0
    try:
        sparkline = json.loads(inst.sparkline_json) if inst.sparkline_json else []
    except Exception:
        sparkline = []
    return {
        "symbol": inst.symbol,
        "name": inst.name,
        "exchange": inst.exchange,
        "currency": inst.currency,
        "instrument_type": inst.instrument_type,
        "last_price": round(inst.last_price, 2),
        "open_price": round(inst.open_price, 2),
        "change": round(change, 2),
        "change_pct": round(change_pct, 2),
        "high_24h": round(inst.high_24h, 2),
        "low_24h": round(inst.low_24h, 2),
        "volume_24h": round(inst.volume_24h, 2),
        "vwap": round(inst.vwap, 2),
        "sparkline": sparkline,
    }


def order_to_dto(order: OrderModel, currency: str = "USD") -> Dict[str, Any]:
    return {
        "order_id": order.order_id,
        "symbol": order.symbol,
        "currency": currency,
        "side": order.side,
        "order_type": order.order_type,
        "quantity": order.quantity,
        "executed_qty": order.executed_qty,
        "remaining_qty": order.remaining_qty,
        "limit_price": round(order.limit_price, 2),
        "avg_fill_price": round(order.avg_fill_price, 2),
        "status": order.status,
        "created_at": order.created_at.isoformat() if order.created_at else "",
        "updated_at": order.updated_at.isoformat() if order.updated_at else "",
    }


def trade_to_dto(trade: TradeModel, currency: str = "USD") -> Dict[str, Any]:
    return {
        "trade_id": trade.trade_id,
        "buy_order_id": trade.buy_order_id,
        "sell_order_id": trade.sell_order_id,
        "symbol": trade.symbol,
        "currency": currency,
        "side": trade.side,
        "execution_price": round(trade.execution_price, 2),
        "quantity": trade.quantity,
        "total_value": round(trade.total_value, 2),
        "fee": round(trade.fee, 2),
        "venue": trade.venue,
        "executed_at": trade.executed_at.isoformat() if trade.executed_at else "",
    }


def snapshot_to_dto(snap: Any, currency: str = "USD", exchange: str = "NASDAQ") -> Dict[str, Any]:
    lat_us = float(snap.last_latency_us)
    # Show realistic sub-ms engine latency floor while reflecting actual measured microseconds
    lat_ms = max(0.01, round(lat_us / 1000.0, 3))
    return {
        "symbol": snap.symbol,
        "currency": currency,
        "exchange": exchange,
        "bids": [
            {
                "price": round(float(l.price), 2),
                "price_cents": int(l.price_cents),
                "qty": int(l.qty),
                "order_count": int(l.order_count),
                "cumulative_qty": int(l.cumulative_qty),
            }
            for l in snap.bids
        ],
        "asks": [
            {
                "price": round(float(l.price), 2),
                "price_cents": int(l.price_cents),
                "qty": int(l.qty),
                "order_count": int(l.order_count),
                "cumulative_qty": int(l.cumulative_qty),
            }
            for l in snap.asks
        ],
        "spread": round(float(snap.spread), 4),
        "spread_bps": round(float(snap.spread_bps), 2),
        "mid_price": round(float(snap.mid_price), 2),
        "best_bid": round(float(snap.best_bid), 2),
        "best_ask": round(float(snap.best_ask), 2),
        "total_bid_qty": int(snap.total_bid_qty),
        "total_ask_qty": int(snap.total_ask_qty),
        "bid_pressure_pct": round(float(snap.bid_pressure_pct), 1),
        "last_latency_us": round(lat_us, 2),
        "latency_ms": lat_ms,
        "sequence_id": int(snap.sequence_id),
        "engine_backend": ENGINE_BACKEND,
    }
