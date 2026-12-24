#include "apex/order_book.hpp"

#include <algorithm>
#include <chrono>
#include <cmath>
#include <limits>

namespace apex {

OrderBook::OrderBook(std::string symbol)
    : symbol_(std::move(symbol)),
      last_seq_(0),
      total_orders_(0),
      total_fills_(0),
      total_cancels_(0),
      last_latency_us_(0.0),
      sum_latency_us_(0.0),
      min_latency_us_(std::numeric_limits<double>::max()),
      max_latency_us_(0.0),
      latency_samples_(0) {}

int64_t OrderBook::now_ns() {
    auto now = std::chrono::steady_clock::now().time_since_epoch();
    return std::chrono::duration_cast<std::chrono::nanoseconds>(now).count();
}

int64_t OrderBook::bucket_price(int64_t price_cents, int64_t tick_cents, Side side) {
    if (tick_cents <= 1) return price_cents;
    if (side == Side::BUY) {
        return (price_cents / tick_cents) * tick_cents;
    }
    // Round asks up to tick boundary so spread never appears inverted
    int64_t rem = price_cents % tick_cents;
    return rem == 0 ? price_cents : price_cents + (tick_cents - rem);
}

void OrderBook::record_latency(double latency_us) {
    last_latency_us_ = latency_us;
    sum_latency_us_ += latency_us;
    if (latency_us < min_latency_us_) min_latency_us_ = latency_us;
    if (latency_us > max_latency_us_) max_latency_us_ = latency_us;
    ++latency_samples_;
}

template <typename BookMap>
void OrderBook::match_against_book(
    Order& incoming,
    BookMap& opposite_book,
    std::vector<Fill>& fills,
    uint64_t& global_seq,
    int64_t& total_value_cents,
    int64_t& total_filled_qty
) {
    while (incoming.remaining_qty > 0 && !opposite_book.empty()) {
        auto level_it = opposite_book.begin();
        int64_t best_price = level_it->first;

        // Price check for limit orders
        if (incoming.type == OrderType::LIMIT) {
            if (incoming.side == Side::BUY && incoming.price < best_price) break;
            if (incoming.side == Side::SELL && incoming.price > best_price) break;
        }

        std::deque<Order>& queue = level_it->second;
        while (incoming.remaining_qty > 0 && !queue.empty()) {
            Order& resting = queue.front();
            int64_t fill_qty = std::min(incoming.remaining_qty, resting.remaining_qty);
            int64_t fill_price = resting.price; // Resting maker price (strict Price-Time priority)

            incoming.remaining_qty -= fill_qty;
            resting.remaining_qty -= fill_qty;
            total_value_cents += fill_price * fill_qty;
            total_filled_qty += fill_qty;

            uint64_t fill_seq = ++global_seq;
            last_seq_ = fill_seq;

            Fill fill;
            fill.symbol = symbol_;
            fill.aggressor_side = incoming.side;
            fill.price = fill_price;
            fill.quantity = fill_qty;
            fill.timestamp_ns = now_ns();
            fill.sequence_id = fill_seq;
            if (incoming.side == Side::BUY) {
                fill.buy_order_id = incoming.order_id;
                fill.buyer_user_id = incoming.user_id;
                fill.sell_order_id = resting.order_id;
                fill.seller_user_id = resting.user_id;
            } else {
                fill.buy_order_id = resting.order_id;
                fill.buyer_user_id = resting.user_id;
                fill.sell_order_id = incoming.order_id;
                fill.seller_user_id = incoming.user_id;
            }

            fills.push_back(fill);
            ++total_fills_;

            if (resting.remaining_qty == 0) {
                resting.status = OrderStatus::FILLED;
                order_index_.erase(resting.order_id);
                queue.pop_front();
            } else {
                resting.status = OrderStatus::PARTIALLY_FILLED;
            }
        }

        if (queue.empty()) {
            opposite_book.erase(level_it);
        }
    }
}

ExecutionResult OrderBook::submit_order(Order order, uint64_t& global_seq) {
    auto t0 = std::chrono::high_resolution_clock::now();

    order.remaining_qty = order.quantity;
    order.status = OrderStatus::OPEN;
    if (order.timestamp_ns <= 0) {
        order.timestamp_ns = now_ns();
    }
    uint64_t order_seq = ++global_seq;
    order.sequence_id = order_seq;
    last_seq_ = order_seq;
    ++total_orders_;

    ExecutionResult result;
    result.sequence_id = order_seq;
    result.rested = false;
    result.executed_qty = 0;
    result.avg_fill_price = 0;

    int64_t total_value_cents = 0;
    int64_t total_filled_qty = 0;

    if (order.quantity <= 0) {
        order.status = OrderStatus::CANCELLED;
        order.remaining_qty = 0;
        result.order = order;
        auto t1 = std::chrono::high_resolution_clock::now();
        result.match_latency_us = std::chrono::duration<double, std::micro>(t1 - t0).count();
        record_latency(result.match_latency_us);
        return result;
    }

    if (order.side == Side::BUY) {
        match_against_book(order, asks_, result.fills, global_seq, total_value_cents, total_filled_qty);
    } else {
        match_against_book(order, bids_, result.fills, global_seq, total_value_cents, total_filled_qty);
    }

    result.executed_qty = total_filled_qty;
    if (total_filled_qty > 0) {
        result.avg_fill_price = static_cast<int64_t>(std::llround(
            static_cast<double>(total_value_cents) / static_cast<double>(total_filled_qty)
        ));
    }

    if (order.remaining_qty == 0) {
        order.status = OrderStatus::FILLED;
    } else if (order.type == OrderType::LIMIT) {
        order.status = (total_filled_qty > 0) ? OrderStatus::PARTIALLY_FILLED : OrderStatus::OPEN;
        if (order.side == Side::BUY) {
            std::deque<Order>& level = bids_[order.price];
            size_t idx = level.size();
            level.push_back(order);
            order_index_[order.order_id] = OrderLocation{order.side, order.price, idx};
        } else {
            std::deque<Order>& level = asks_[order.price];
            size_t idx = level.size();
            level.push_back(order);
            order_index_[order.order_id] = OrderLocation{order.side, order.price, idx};
        }
        result.rested = true;
    } else {
        // MARKET order never rests on the book; unfilled remainder is cancelled (IOC semantics)
        order.status = (total_filled_qty > 0) ? OrderStatus::PARTIALLY_FILLED : OrderStatus::CANCELLED;
    }

    result.order = order;

    auto t1 = std::chrono::high_resolution_clock::now();
    result.match_latency_us = std::chrono::duration<double, std::micro>(t1 - t0).count();
    record_latency(result.match_latency_us);

    return result;
}

template <typename BookMap>
static bool erase_from_book(
    BookMap& book,
    int64_t price,
    size_t hint_index,
    const std::string& order_id
) {
    auto level_it = book.find(price);
    if (level_it == book.end()) return false;

    std::deque<Order>& queue = level_it->second;
    if (hint_index < queue.size() && queue[hint_index].order_id == order_id) {
        queue[hint_index].status = OrderStatus::CANCELLED;
        queue.erase(queue.begin() + static_cast<std::ptrdiff_t>(hint_index));
    } else {
        auto it = std::find_if(queue.begin(), queue.end(), [&](const Order& o) {
            return o.order_id == order_id;
        });
        if (it == queue.end()) return false;
        it->status = OrderStatus::CANCELLED;
        queue.erase(it);
    }

    if (queue.empty()) {
        book.erase(level_it);
    }
    return true;
}

bool OrderBook::cancel_order(const std::string& order_id) {
    auto idx_it = order_index_.find(order_id);
    if (idx_it == order_index_.end()) return false;

    OrderLocation loc = idx_it->second;
    bool removed = false;
    if (loc.side == Side::BUY) {
        removed = erase_from_book(bids_, loc.price, loc.hint_index, order_id);
    } else {
        removed = erase_from_book(asks_, loc.price, loc.hint_index, order_id);
    }

    if (removed) {
        order_index_.erase(idx_it);
        ++total_cancels_;
    }
    return removed;
}

bool OrderBook::has_order(const std::string& order_id) const {
    return order_index_.find(order_id) != order_index_.end();
}

const Order* OrderBook::find_order(const std::string& order_id) const {
    auto idx_it = order_index_.find(order_id);
    if (idx_it == order_index_.end()) return nullptr;
    const OrderLocation& loc = idx_it->second;
    if (loc.side == Side::BUY) {
        auto lvl = bids_.find(loc.price);
        if (lvl == bids_.end()) return nullptr;
        for (const auto& o : lvl->second) {
            if (o.order_id == order_id) return &o;
        }
    } else {
        auto lvl = asks_.find(loc.price);
        if (lvl == asks_.end()) return nullptr;
        for (const auto& o : lvl->second) {
            if (o.order_id == order_id) return &o;
        }
    }
    return nullptr;
}

int64_t OrderBook::best_bid_cents() const {
    return bids_.empty() ? 0 : bids_.begin()->first;
}

int64_t OrderBook::best_ask_cents() const {
    return asks_.empty() ? 0 : asks_.begin()->first;
}

L2Snapshot OrderBook::get_snapshot(size_t depth, double tick_size) const {
    L2Snapshot snap;
    snap.symbol = symbol_;
    snap.sequence_id = last_seq_;
    snap.last_latency_us = last_latency_us_;
    snap.timestamp_ns = now_ns();
    snap.total_bid_qty = 0;
    snap.total_ask_qty = 0;
    snap.spread = 0.0;
    snap.spread_bps = 0.0;
    snap.mid_price = 0.0;
    snap.best_bid = 0.0;
    snap.best_ask = 0.0;
    snap.bid_pressure_pct = 50.0;

    int64_t tick_cents = std::max<int64_t>(1, static_cast<int64_t>(std::llround(tick_size * 100.0)));

    // Aggregate bids (descending price order)
    std::map<int64_t, std::pair<int64_t, int64_t>, std::greater<int64_t>> agg_bids;
    for (const auto& kv : bids_) {
        int64_t b_price = bucket_price(kv.first, tick_cents, Side::BUY);
        int64_t qty_sum = 0;
        int64_t cnt = 0;
        for (const auto& o : kv.second) {
            qty_sum += o.remaining_qty;
            ++cnt;
        }
        if (qty_sum > 0) {
            agg_bids[b_price].first += qty_sum;
            agg_bids[b_price].second += cnt;
        }
    }

    int64_t cum_bid = 0;
    for (const auto& kv : agg_bids) {
        if (snap.bids.size() >= depth) break;
        cum_bid += kv.second.first;
        DepthLevel lvl;
        lvl.price_cents = kv.first;
        lvl.price = static_cast<double>(kv.first) / 100.0;
        lvl.qty = kv.second.first;
        lvl.order_count = kv.second.second;
        lvl.cumulative_qty = cum_bid;
        snap.bids.push_back(lvl);
    }
    snap.total_bid_qty = cum_bid;

    // Aggregate asks (ascending price order)
    std::map<int64_t, std::pair<int64_t, int64_t>> agg_asks;
    for (const auto& kv : asks_) {
        int64_t a_price = bucket_price(kv.first, tick_cents, Side::SELL);
        int64_t qty_sum = 0;
        int64_t cnt = 0;
        for (const auto& o : kv.second) {
            qty_sum += o.remaining_qty;
            ++cnt;
        }
        if (qty_sum > 0) {
            agg_asks[a_price].first += qty_sum;
            agg_asks[a_price].second += cnt;
        }
    }

    int64_t cum_ask = 0;
    for (const auto& kv : agg_asks) {
        if (snap.asks.size() >= depth) break;
        cum_ask += kv.second.first;
        DepthLevel lvl;
        lvl.price_cents = kv.first;
        lvl.price = static_cast<double>(kv.first) / 100.0;
        lvl.qty = kv.second.first;
        lvl.order_count = kv.second.second;
        lvl.cumulative_qty = cum_ask;
        snap.asks.push_back(lvl);
    }
    snap.total_ask_qty = cum_ask;

    if (!bids_.empty()) {
        snap.best_bid = static_cast<double>(bids_.begin()->first) / 100.0;
    }
    if (!asks_.empty()) {
        snap.best_ask = static_cast<double>(asks_.begin()->first) / 100.0;
    }
    if (!bids_.empty() && !asks_.empty()) {
        snap.spread = snap.best_ask - snap.best_bid;
        snap.mid_price = (snap.best_ask + snap.best_bid) * 0.5;
        if (snap.mid_price > 0.0) {
            snap.spread_bps = (snap.spread / snap.mid_price) * 10000.0;
        }
    } else if (!bids_.empty()) {
        snap.mid_price = snap.best_bid;
    } else if (!asks_.empty()) {
        snap.mid_price = snap.best_ask;
    }

    int64_t total_depth = snap.total_bid_qty + snap.total_ask_qty;
    if (total_depth > 0) {
        snap.bid_pressure_pct = (static_cast<double>(snap.total_bid_qty) / static_cast<double>(total_depth)) * 100.0;
    }

    return snap;
}

EngineStats OrderBook::get_stats() const {
    EngineStats s;
    s.symbol = symbol_;
    s.total_orders = total_orders_;
    s.total_fills = total_fills_;
    s.total_cancels = total_cancels_;
    s.open_bid_orders = 0;
    for (const auto& kv : bids_) s.open_bid_orders += kv.second.size();
    s.open_ask_orders = 0;
    for (const auto& kv : asks_) s.open_ask_orders += kv.second.size();
    s.last_latency_us = last_latency_us_;
    s.avg_latency_us = latency_samples_ > 0 ? sum_latency_us_ / static_cast<double>(latency_samples_) : 0.0;
    s.min_latency_us = latency_samples_ > 0 ? min_latency_us_ : 0.0;
    s.max_latency_us = max_latency_us_;
    s.sequence_id = last_seq_;
    s.best_bid = bids_.empty() ? 0.0 : static_cast<double>(bids_.begin()->first) / 100.0;
    s.best_ask = asks_.empty() ? 0.0 : static_cast<double>(asks_.begin()->first) / 100.0;
    if (!bids_.empty() && !asks_.empty()) {
        s.spread = s.best_ask - s.best_bid;
        s.mid_price = (s.best_ask + s.best_bid) * 0.5;
    } else {
        s.spread = 0.0;
        s.mid_price = std::max(s.best_bid, s.best_ask);
    }
    return s;
}

void OrderBook::clear() {
    bids_.clear();
    asks_.clear();
    order_index_.clear();
}

} // namespace apex
