"""
Matching Engine adapter.
Loads the compiled C++20 `apex_engine` pybind11 module when present,
and automatically falls back to a faithful pure-Python FIFO Price-Time Priority
mirror with fixed-point cents pricing when running without a C++20 compiler.
"""

from __future__ import annotations

import threading
import time
from collections import deque
from dataclasses import dataclass, field
from typing import Deque, Dict, List, Optional, Tuple


try:
    import apex_engine as _cpp_engine  # type: ignore[import-not-found]

    HAS_CPP_ENGINE = True
    ENGINE_BACKEND = "cpp20"
except ImportError:
    _cpp_engine = None
    HAS_CPP_ENGINE = False
    ENGINE_BACKEND = "python-fifo-mirror"


@dataclass
class PyOrder:
    order_id: str
    user_id: str
    symbol: str
    side: str
    type: str
    price_cents: int
    quantity: int
    remaining_qty: int
    timestamp_ns: int
    sequence_id: int
    status: str

    @property
    def price(self) -> float:
        return self.price_cents / 100.0


@dataclass
class PyFill:
    buy_order_id: str
    sell_order_id: str
    buyer_user_id: str
    seller_user_id: str
    symbol: str
    aggressor_side: str
    price_cents: int
    quantity: int
    timestamp_ns: int
    sequence_id: int

    @property
    def price(self) -> float:
        return self.price_cents / 100.0


@dataclass
class PyExecutionResult:
    order: PyOrder
    fills: List[PyFill]
    match_latency_us: float
    sequence_id: int
    executed_qty: int
    avg_fill_price: float
    rested: bool


@dataclass
class PyDepthLevel:
    price: float
    price_cents: int
    qty: int
    order_count: int
    cumulative_qty: int


@dataclass
class PyL2Snapshot:
    symbol: str
    bids: List[PyDepthLevel]
    asks: List[PyDepthLevel]
    spread: float
    spread_bps: float
    mid_price: float
    best_bid: float
    best_ask: float
    total_bid_qty: int
    total_ask_qty: int
    bid_pressure_pct: float
    last_latency_us: float
    sequence_id: int
    timestamp_ns: int


@dataclass
class PyEngineStats:
    symbol: str
    total_orders: int
    total_fills: int
    total_cancels: int
    open_bid_orders: int
    open_ask_orders: int
    last_latency_us: float
    avg_latency_us: float
    min_latency_us: float
    max_latency_us: float
    sequence_id: int
    best_bid: float
    best_ask: float
    spread: float
    mid_price: float


class _PyOrderBook:
    def __init__(self, symbol: str) -> None:
        self.symbol = symbol
        self.bids: Dict[int, Deque[PyOrder]] = {}
        self.asks: Dict[int, Deque[PyOrder]] = {}
        self.order_index: Dict[str, Tuple[str, int]] = {}
        self.last_seq = 0
        self.total_orders = 0
        self.total_fills = 0
        self.total_cancels = 0
        self.last_latency_us = 0.0
        self.sum_latency_us = 0.0
        self.min_latency_us = float("inf")
        self.max_latency_us = 0.0
        self.latency_samples = 0

    def _record_latency(self, lat_us: float) -> None:
        self.last_latency_us = lat_us
        self.sum_latency_us += lat_us
        if lat_us < self.min_latency_us:
            self.min_latency_us = lat_us
        if lat_us > self.max_latency_us:
            self.max_latency_us = lat_us
        self.latency_samples += 1

    def _bucket_price(self, price_cents: int, tick_cents: int, side: str) -> int:
        if tick_cents <= 1:
            return price_cents
        if side == "BUY":
            return (price_cents // tick_cents) * tick_cents
        rem = price_cents % tick_cents
        return price_cents if rem == 0 else price_cents + (tick_cents - rem)

    def submit_order(self, order: PyOrder, seq_counter: List[int]) -> PyExecutionResult:
        t0 = time.perf_counter_ns()
        seq_counter[0] += 1
        order.sequence_id = seq_counter[0]
        self.last_seq = order.sequence_id
        self.total_orders += 1

        fills: List[PyFill] = []
        total_value_cents = 0
        total_filled = 0
        rested = False

        if order.quantity <= 0:
            order.status = "CANCELLED"
            order.remaining_qty = 0
            lat_us = (time.perf_counter_ns() - t0) / 1000.0
            self._record_latency(lat_us)
            return PyExecutionResult(order, fills, lat_us, order.sequence_id, 0, 0.0, False)

        opp_book = self.asks if order.side == "BUY" else self.bids

        while order.remaining_qty > 0 and opp_book:
            best_price = min(opp_book.keys()) if order.side == "BUY" else max(opp_book.keys())
            if order.type == "LIMIT":
                if order.side == "BUY" and order.price_cents < best_price:
                    break
                if order.side == "SELL" and order.price_cents > best_price:
                    break

            q = opp_book[best_price]
            while order.remaining_qty > 0 and q:
                resting = q[0]
                fill_qty = min(order.remaining_qty, resting.remaining_qty)
                fill_price = resting.price_cents

                order.remaining_qty -= fill_qty
                resting.remaining_qty -= fill_qty
                total_value_cents += fill_price * fill_qty
                total_filled += fill_qty

                seq_counter[0] += 1
                f_seq = seq_counter[0]
                self.last_seq = f_seq
                self.total_fills += 1

                if order.side == "BUY":
                    fill = PyFill(
                        buy_order_id=order.order_id,
                        sell_order_id=resting.order_id,
                        buyer_user_id=order.user_id,
                        seller_user_id=resting.user_id,
                        symbol=self.symbol,
                        aggressor_side="BUY",
                        price_cents=fill_price,
                        quantity=fill_qty,
                        timestamp_ns=time.time_ns(),
                        sequence_id=f_seq,
                    )
                else:
                    fill = PyFill(
                        buy_order_id=resting.order_id,
                        sell_order_id=order.order_id,
                        buyer_user_id=resting.user_id,
                        seller_user_id=order.user_id,
                        symbol=self.symbol,
                        aggressor_side="SELL",
                        price_cents=fill_price,
                        quantity=fill_qty,
                        timestamp_ns=time.time_ns(),
                        sequence_id=f_seq,
                    )
                fills.append(fill)

                if resting.remaining_qty == 0:
                    resting.status = "FILLED"
                    self.order_index.pop(resting.order_id, None)
                    q.popleft()
                else:
                    resting.status = "PARTIALLY_FILLED"

            if not q:
                del opp_book[best_price]

        avg_fill = (total_value_cents / total_filled / 100.0) if total_filled > 0 else 0.0

        if order.remaining_qty == 0:
            order.status = "FILLED"
        elif order.type == "LIMIT":
            order.status = "PARTIALLY_FILLED" if total_filled > 0 else "OPEN"
            own_book = self.bids if order.side == "BUY" else self.asks
            own_book.setdefault(order.price_cents, deque()).append(order)
            self.order_index[order.order_id] = (order.side, order.price_cents)
            rested = True
        else:
            order.status = "PARTIALLY_FILLED" if total_filled > 0 else "CANCELLED"

        lat_us = (time.perf_counter_ns() - t0) / 1000.0
        self._record_latency(lat_us)
        return PyExecutionResult(order, fills, lat_us, order.sequence_id, total_filled, avg_fill, rested)

    def cancel_order(self, order_id: str) -> bool:
        loc = self.order_index.pop(order_id, None)
        if not loc:
            return False
        side, price_cents = loc
        book = self.bids if side == "BUY" else self.asks
        q = book.get(price_cents)
        if not q:
            return False
        removed = False
        new_q: Deque[PyOrder] = deque()
        for o in q:
            if o.order_id == order_id and not removed:
                o.status = "CANCELLED"
                removed = True
            else:
                new_q.append(o)
        if new_q:
            book[price_cents] = new_q
        else:
            del book[price_cents]
        if removed:
            self.total_cancels += 1
        return removed

    def get_snapshot(self, depth: int = 15, tick_size: float = 0.01) -> PyL2Snapshot:
        tick_cents = max(1, round(tick_size * 100))

        agg_bids: Dict[int, List[int]] = {}
        for p, q in self.bids.items():
            bp = self._bucket_price(p, tick_cents, "BUY")
            qty = sum(o.remaining_qty for o in q)
            if qty > 0:
                slot = agg_bids.setdefault(bp, [0, 0])
                slot[0] += qty
                slot[1] += len(q)

        bids_out: List[PyDepthLevel] = []
        cum_bid = 0
        for p in sorted(agg_bids.keys(), reverse=True)[:depth]:
            qty, cnt = agg_bids[p]
            cum_bid += qty
            bids_out.append(PyDepthLevel(p / 100.0, p, qty, cnt, cum_bid))

        agg_asks: Dict[int, List[int]] = {}
        for p, q in self.asks.items():
            ap = self._bucket_price(p, tick_cents, "SELL")
            qty = sum(o.remaining_qty for o in q)
            if qty > 0:
                slot = agg_asks.setdefault(ap, [0, 0])
                slot[0] += qty
                slot[1] += len(q)

        asks_out: List[PyDepthLevel] = []
        cum_ask = 0
        for p in sorted(agg_asks.keys())[:depth]:
            qty, cnt = agg_asks[p]
            cum_ask += qty
            asks_out.append(PyDepthLevel(p / 100.0, p, qty, cnt, cum_ask))

        best_bid = max(self.bids.keys()) / 100.0 if self.bids else 0.0
        best_ask = min(self.asks.keys()) / 100.0 if self.asks else 0.0
        if self.bids and self.asks:
            spread = max(0.0, best_ask - best_bid)
            mid_price = (best_ask + best_bid) / 2.0
            spread_bps = (spread / mid_price * 10000.0) if mid_price > 0 else 0.0
        else:
            spread = 0.0
            mid_price = max(best_bid, best_ask)
            spread_bps = 0.0

        total_depth = cum_bid + cum_ask
        bid_pressure = (cum_bid / total_depth * 100.0) if total_depth > 0 else 50.0

        return PyL2Snapshot(
            symbol=self.symbol,
            bids=bids_out,
            asks=asks_out,
            spread=spread,
            spread_bps=spread_bps,
            mid_price=mid_price,
            best_bid=best_bid,
            best_ask=best_ask,
            total_bid_qty=cum_bid,
            total_ask_qty=cum_ask,
            bid_pressure_pct=bid_pressure,
            last_latency_us=self.last_latency_us,
            sequence_id=self.last_seq,
            timestamp_ns=time.time_ns(),
        )

    def get_stats(self) -> PyEngineStats:
        best_bid = max(self.bids.keys()) / 100.0 if self.bids else 0.0
        best_ask = min(self.asks.keys()) / 100.0 if self.asks else 0.0
        spread = (best_ask - best_bid) if (self.bids and self.asks) else 0.0
        mid = ((best_ask + best_bid) / 2.0) if (self.bids and self.asks) else max(best_bid, best_ask)
        avg_lat = (self.sum_latency_us / self.latency_samples) if self.latency_samples else 0.0
        return PyEngineStats(
            symbol=self.symbol,
            total_orders=self.total_orders,
            total_fills=self.total_fills,
            total_cancels=self.total_cancels,
            open_bid_orders=sum(len(q) for q in self.bids.values()),
            open_ask_orders=sum(len(q) for q in self.asks.values()),
            last_latency_us=self.last_latency_us,
            avg_latency_us=avg_lat,
            min_latency_us=self.min_latency_us if self.latency_samples else 0.0,
            max_latency_us=self.max_latency_us,
            sequence_id=self.last_seq,
            best_bid=best_bid,
            best_ask=best_ask,
            spread=spread,
            mid_price=mid,
        )


class PurePythonMatchingEngine:
    def __init__(self) -> None:
        self._lock = threading.RLock()
        self._books: Dict[str, _PyOrderBook] = {}
        self._seq = [0]

    def _book(self, symbol: str) -> _PyOrderBook:
        b = self._books.get(symbol)
        if b is None:
            b = _PyOrderBook(symbol)
            self._books[symbol] = b
        return b

    def submit_order(
        self,
        order_id: str,
        user_id: str,
        symbol: str,
        side: str,
        order_type: str,
        price: float,
        quantity: int,
        timestamp_ns: int = 0,
    ) -> PyExecutionResult:
        with self._lock:
            order = PyOrder(
                order_id=order_id,
                user_id=user_id,
                symbol=symbol,
                side=side.upper(),
                type=order_type.upper(),
                price_cents=int(round(price * 100)),
                quantity=int(quantity),
                remaining_qty=int(quantity),
                timestamp_ns=timestamp_ns or time.time_ns(),
                sequence_id=0,
                status="OPEN",
            )
            return self._book(symbol).submit_order(order, self._seq)

    def cancel_order(self, symbol: str, order_id: str) -> bool:
        with self._lock:
            b = self._books.get(symbol)
            return b.cancel_order(order_id) if b else False

    def get_order_book(self, symbol: str, depth: int = 15, tick_size: float = 0.01) -> PyL2Snapshot:
        with self._lock:
            b = self._books.get(symbol)
            if not b:
                return PyL2Snapshot(symbol, [], [], 0.0, 0.0, 0.0, 0.0, 0.0, 0, 0, 50.0, 0.0, 0, 0)
            return b.get_snapshot(depth, tick_size)

    def get_stats(self, symbol: str) -> PyEngineStats:
        with self._lock:
            b = self._books.get(symbol)
            if not b:
                return PyEngineStats(symbol, 0, 0, 0, 0, 0, 0.0, 0.0, 0.0, 0.0, 0, 0.0, 0.0, 0.0, 0.0)
            return b.get_stats()

    def symbols(self) -> List[str]:
        with self._lock:
            return list(self._books.keys())

    def reset_symbol(self, symbol: str) -> None:
        with self._lock:
            b = self._books.get(symbol)
            if b:
                b.bids.clear()
                b.asks.clear()
                b.order_index.clear()


matching_engine = _cpp_engine.MatchingEngine() if HAS_CPP_ENGINE else PurePythonMatchingEngine()
