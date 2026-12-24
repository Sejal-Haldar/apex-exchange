#include "apex/matching_engine.hpp"

#include <algorithm>
#include <cctype>
#include <cmath>
#include <stdexcept>

#ifdef APEX_SINGLE_THREADED
#define APEX_LOCK() ((void)0)
#else
#define APEX_LOCK() std::lock_guard<std::mutex> lock(mutex_)
#endif

namespace apex {

MatchingEngine::MatchingEngine() : global_seq_(0) {}

int64_t MatchingEngine::to_cents(double price) {
    return static_cast<int64_t>(std::llround(price * 100.0));
}

OrderBook& MatchingEngine::get_or_create_book(const std::string& symbol) {
    auto it = books_.find(symbol);
    if (it == books_.end()) {
        auto book = std::unique_ptr<OrderBook>(new OrderBook(symbol));
        OrderBook& ref = *book;
        books_.emplace(symbol, std::move(book));
        return ref;
    }
    return *(it->second);
}

ExecutionResult MatchingEngine::submit_order(
    const std::string& order_id,
    const std::string& user_id,
    const std::string& symbol,
    Side side,
    OrderType type,
    int64_t price_cents,
    int64_t quantity,
    int64_t timestamp_ns
) {
    APEX_LOCK();
    OrderBook& book = get_or_create_book(symbol);

    Order order;
    order.order_id = order_id;
    order.user_id = user_id;
    order.symbol = symbol;
    order.side = side;
    order.type = type;
    order.price = price_cents;
    order.quantity = quantity;
    order.remaining_qty = quantity;
    order.timestamp_ns = timestamp_ns;
    order.sequence_id = 0;
    order.status = OrderStatus::OPEN;

    return book.submit_order(std::move(order), global_seq_);
}

ExecutionResult MatchingEngine::submit_order_dollars(
    const std::string& order_id,
    const std::string& user_id,
    const std::string& symbol,
    const std::string& side_str,
    const std::string& type_str,
    double price,
    int64_t quantity,
    int64_t timestamp_ns
) {
    std::string s = side_str;
    std::string t = type_str;
    std::transform(s.begin(), s.end(), s.begin(), [](unsigned char c) { return static_cast<char>(std::toupper(c)); });
    std::transform(t.begin(), t.end(), t.begin(), [](unsigned char c) { return static_cast<char>(std::toupper(c)); });

    Side side = (s == "BUY") ? Side::BUY : (s == "SELL" ? Side::SELL : throw std::invalid_argument("Invalid side: " + side_str));
    OrderType type = (t == "LIMIT") ? OrderType::LIMIT : (t == "MARKET" ? OrderType::MARKET : throw std::invalid_argument("Invalid order type: " + type_str));

    return submit_order(order_id, user_id, symbol, side, type, to_cents(price), quantity, timestamp_ns);
}

bool MatchingEngine::cancel_order(const std::string& symbol, const std::string& order_id) {
    APEX_LOCK();
    auto it = books_.find(symbol);
    if (it == books_.end()) return false;
    return it->second->cancel_order(order_id);
}

L2Snapshot MatchingEngine::get_order_book(const std::string& symbol, size_t depth, double tick_size) const {
    APEX_LOCK();
    auto it = books_.find(symbol);
    if (it == books_.end()) {
        L2Snapshot empty;
        empty.symbol = symbol;
        empty.spread = 0.0;
        empty.spread_bps = 0.0;
        empty.mid_price = 0.0;
        empty.best_bid = 0.0;
        empty.best_ask = 0.0;
        empty.total_bid_qty = 0;
        empty.total_ask_qty = 0;
        empty.bid_pressure_pct = 50.0;
        empty.last_latency_us = 0.0;
        empty.sequence_id = 0;
        empty.timestamp_ns = 0;
        return empty;
    }
    return it->second->get_snapshot(depth, tick_size);
}

EngineStats MatchingEngine::get_stats(const std::string& symbol) const {
    APEX_LOCK();
    auto it = books_.find(symbol);
    if (it == books_.end()) {
        EngineStats empty;
        empty.symbol = symbol;
        empty.total_orders = 0;
        empty.total_fills = 0;
        empty.total_cancels = 0;
        empty.open_bid_orders = 0;
        empty.open_ask_orders = 0;
        empty.last_latency_us = 0.0;
        empty.avg_latency_us = 0.0;
        empty.min_latency_us = 0.0;
        empty.max_latency_us = 0.0;
        empty.sequence_id = 0;
        empty.best_bid = 0.0;
        empty.best_ask = 0.0;
        empty.spread = 0.0;
        empty.mid_price = 0.0;
        return empty;
    }
    return it->second->get_stats();
}

std::vector<std::string> MatchingEngine::symbols() const {
    APEX_LOCK();
    std::vector<std::string> out;
    out.reserve(books_.size());
    for (const auto& kv : books_) out.push_back(kv.first);
    return out;
}

void MatchingEngine::reset_symbol(const std::string& symbol) {
    APEX_LOCK();
    auto it = books_.find(symbol);
    if (it != books_.end()) it->second->clear();
}

} // namespace apex
