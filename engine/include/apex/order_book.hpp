#pragma once

#include "apex/types.hpp"

#include <deque>
#include <functional>
#include <map>
#include <string>
#include <unordered_map>

namespace apex {

using BidBook = std::map<int64_t, std::deque<Order>, std::greater<int64_t>>;
using AskBook = std::map<int64_t, std::deque<Order>>;

class OrderBook {
public:
    explicit OrderBook(std::string symbol);

    const std::string& symbol() const { return symbol_; }

    ExecutionResult submit_order(Order order, uint64_t& global_seq);
    bool cancel_order(const std::string& order_id);
    bool has_order(const std::string& order_id) const;
    const Order* find_order(const std::string& order_id) const;

    L2Snapshot get_snapshot(size_t depth = 15, double tick_size = 0.01) const;
    EngineStats get_stats() const;

    int64_t best_bid_cents() const;
    int64_t best_ask_cents() const;
    size_t open_order_count() const { return order_index_.size(); }

    void clear();

private:
    static int64_t now_ns();
    static int64_t bucket_price(int64_t price_cents, int64_t tick_cents, Side side);

    template <typename BookMap>
    void match_against_book(
        Order& incoming,
        BookMap& opposite_book,
        std::vector<Fill>& fills,
        uint64_t& global_seq,
        int64_t& total_value_cents,
        int64_t& total_filled_qty
    );

    void record_latency(double latency_us);

    std::string symbol_;
    BidBook bids_;
    AskBook asks_;
    std::unordered_map<std::string, OrderLocation> order_index_;

    uint64_t last_seq_;
    uint64_t total_orders_;
    uint64_t total_fills_;
    uint64_t total_cancels_;
    double last_latency_us_;
    double sum_latency_us_;
    double min_latency_us_;
    double max_latency_us_;
    uint64_t latency_samples_;
};

} // namespace apex
