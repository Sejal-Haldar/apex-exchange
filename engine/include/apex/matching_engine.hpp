#pragma once

#include "apex/order_book.hpp"
#include "apex/types.hpp"

#include <memory>
#ifndef APEX_SINGLE_THREADED
#include <mutex>
#endif
#include <string>
#include <unordered_map>
#include <vector>

namespace apex {

class MatchingEngine {
public:
    MatchingEngine();

    ExecutionResult submit_order(
        const std::string& order_id,
        const std::string& user_id,
        const std::string& symbol,
        Side side,
        OrderType type,
        int64_t price_cents,
        int64_t quantity,
        int64_t timestamp_ns = 0
    );

    ExecutionResult submit_order_dollars(
        const std::string& order_id,
        const std::string& user_id,
        const std::string& symbol,
        const std::string& side_str,
        const std::string& type_str,
        double price,
        int64_t quantity,
        int64_t timestamp_ns = 0
    );

    bool cancel_order(const std::string& symbol, const std::string& order_id);

    L2Snapshot get_order_book(const std::string& symbol, size_t depth = 15, double tick_size = 0.01) const;

    EngineStats get_stats(const std::string& symbol) const;

    std::vector<std::string> symbols() const;

    void reset_symbol(const std::string& symbol);

private:
    OrderBook& get_or_create_book(const std::string& symbol);
    static int64_t to_cents(double price);

#ifndef APEX_SINGLE_THREADED
    mutable std::mutex mutex_;
#endif
    std::unordered_map<std::string, std::unique_ptr<OrderBook>> books_;
    uint64_t global_seq_;
};

} // namespace apex
