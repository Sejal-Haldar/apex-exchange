#pragma once

#include <cstdint>
#include <string>
#include <vector>

namespace apex {

enum class Side {
    BUY = 0,
    SELL = 1
};

enum class OrderType {
    LIMIT = 0,
    MARKET = 1
};

enum class OrderStatus {
    OPEN = 0,
    PARTIALLY_FILLED = 1,
    FILLED = 2,
    CANCELLED = 3
};

inline std::string to_string(Side s) {
    return s == Side::BUY ? "BUY" : "SELL";
}

inline std::string to_string(OrderType t) {
    return t == OrderType::LIMIT ? "LIMIT" : "MARKET";
}

inline std::string to_string(OrderStatus st) {
    switch (st) {
        case OrderStatus::OPEN: return "OPEN";
        case OrderStatus::PARTIALLY_FILLED: return "PARTIALLY_FILLED";
        case OrderStatus::FILLED: return "FILLED";
        case OrderStatus::CANCELLED: return "CANCELLED";
    }
    return "OPEN";
}

struct Order {
    std::string order_id;
    std::string user_id;
    std::string symbol;
    Side side;
    OrderType type;
    int64_t price;          // Fixed-point cents (or ticks: price * 100)
    int64_t quantity;
    int64_t remaining_qty;
    int64_t timestamp_ns;
    uint64_t sequence_id;
    OrderStatus status;
};

struct Fill {
    std::string buy_order_id;
    std::string sell_order_id;
    std::string buyer_user_id;
    std::string seller_user_id;
    std::string symbol;
    Side aggressor_side;
    int64_t price;          // Fixed-point cents
    int64_t quantity;
    int64_t timestamp_ns;
    uint64_t sequence_id;
};

struct ExecutionResult {
    Order order;
    std::vector<Fill> fills;
    double match_latency_us;
    uint64_t sequence_id;
    int64_t executed_qty;
    int64_t avg_fill_price; // Fixed-point cents (0 if no fills)
    bool rested;
};

struct DepthLevel {
    double price;
    int64_t price_cents;
    int64_t qty;
    int64_t order_count;
    int64_t cumulative_qty;
};

struct L2Snapshot {
    std::string symbol;
    std::vector<DepthLevel> bids;
    std::vector<DepthLevel> asks;
    double spread;
    double spread_bps;
    double mid_price;
    double best_bid;
    double best_ask;
    int64_t total_bid_qty;
    int64_t total_ask_qty;
    double bid_pressure_pct;
    double last_latency_us;
    uint64_t sequence_id;
    int64_t timestamp_ns;
};

struct EngineStats {
    std::string symbol;
    uint64_t total_orders;
    uint64_t total_fills;
    uint64_t total_cancels;
    uint64_t open_bid_orders;
    uint64_t open_ask_orders;
    double last_latency_us;
    double avg_latency_us;
    double min_latency_us;
    double max_latency_us;
    uint64_t sequence_id;
    double best_bid;
    double best_ask;
    double spread;
    double mid_price;
};

struct OrderLocation {
    Side side;
    int64_t price;
    size_t hint_index;
};

} // namespace apex
