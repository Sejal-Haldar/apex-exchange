#include "apex/matching_engine.hpp"

#include <cassert>
#include <cmath>
#include <iostream>
#include <string>

using namespace apex;

static int tests_passed = 0;

#define CHECK(cond, msg)                                                      \
    do {                                                                      \
        if (!(cond)) {                                                        \
            std::cerr << "[FAIL] " << msg << " (line " << __LINE__ << ")\n";  \
            std::exit(1);                                                     \
        }                                                                     \
    } while (0)

#define PASS(name)                                                            \
    do {                                                                      \
        ++tests_passed;                                                       \
        std::cout << "[PASS] " << name << "\n";                               \
    } while (0)

void test_full_limit_fill() {
    MatchingEngine engine;
    auto r1 = engine.submit_order_dollars("S1", "MM-1", "AAPL", "SELL", "LIMIT", 234.10, 100);
    CHECK(r1.rested, "Sell order should rest");
    CHECK(r1.fills.empty(), "No fills expected for first resting order");
    CHECK(r1.order.status == OrderStatus::OPEN, "Status should be OPEN");

    auto r2 = engine.submit_order_dollars("B1", "TRADER-04", "AAPL", "BUY", "LIMIT", 234.10, 100);
    CHECK(!r2.rested, "Aggressing buy should not rest");
    CHECK(r2.fills.size() == 1, "Expected 1 fill");
    CHECK(r2.executed_qty == 100, "Expected 100 filled");
    CHECK(r2.fills[0].price == 23410, "Fill price should be maker price 23410 cents");
    CHECK(r2.fills[0].buy_order_id == "B1", "Buy order ID mismatch");
    CHECK(r2.fills[0].sell_order_id == "S1", "Sell order ID mismatch");
    CHECK(r2.order.status == OrderStatus::FILLED, "Status should be FILLED");

    auto snap = engine.get_order_book("AAPL", 10, 0.01);
    CHECK(snap.bids.empty() && snap.asks.empty(), "Book should be empty after full fill");
    PASS("Full Limit Fill");
}

void test_partial_fill_and_rest() {
    MatchingEngine engine;
    engine.submit_order_dollars("S1", "MM-1", "NVDA", "SELL", "LIMIT", 138.45, 60);
    auto r = engine.submit_order_dollars("B1", "TRADER-04", "NVDA", "BUY", "LIMIT", 138.50, 150);

    CHECK(r.fills.size() == 1, "Expected 1 fill");
    CHECK(r.fills[0].quantity == 60, "Expected 60 shares filled");
    CHECK(r.fills[0].price == 13845, "Expected price improvement to maker price $138.45");
    CHECK(r.order.remaining_qty == 90, "Expected 90 remaining");
    CHECK(r.order.status == OrderStatus::PARTIALLY_FILLED, "Expected PARTIALLY_FILLED");
    CHECK(r.rested, "Remainder should rest on book");

    auto snap = engine.get_order_book("NVDA", 10, 0.01);
    CHECK(snap.asks.empty(), "Asks should be exhausted");
    CHECK(snap.bids.size() == 1, "Expected 1 bid level");
    CHECK(snap.bids[0].price_cents == 13850, "Resting bid price should be $138.50");
    CHECK(snap.bids[0].qty == 90, "Resting bid qty should be 90");
    PASS("Partial Fill & Rest with Price Improvement");
}

void test_fifo_price_time_priority() {
    MatchingEngine engine;
    engine.submit_order_dollars("S1", "U1", "MSFT", "SELL", "LIMIT", 438.10, 50);
    engine.submit_order_dollars("S2", "U2", "MSFT", "SELL", "LIMIT", 438.10, 75);
    engine.submit_order_dollars("S3", "U3", "MSFT", "SELL", "LIMIT", 438.05, 40); // Better price

    // Buy 100 @ 438.20: must hit S3 (40 @ 438.05), then S1 (50 @ 438.10), then S2 (10 @ 438.10)
    auto r = engine.submit_order_dollars("B1", "TRADER-04", "MSFT", "BUY", "LIMIT", 438.20, 100);
    CHECK(r.fills.size() == 3, "Expected 3 FIFO fills");
    CHECK(r.fills[0].sell_order_id == "S3" && r.fills[0].quantity == 40 && r.fills[0].price == 43805, "1st fill must be best price S3");
    CHECK(r.fills[1].sell_order_id == "S1" && r.fills[1].quantity == 50 && r.fills[1].price == 43810, "2nd fill must be earliest S1");
    CHECK(r.fills[2].sell_order_id == "S2" && r.fills[2].quantity == 10 && r.fills[2].price == 43810, "3rd fill must be S2 partial");

    auto snap = engine.get_order_book("MSFT", 10, 0.01);
    CHECK(snap.asks.size() == 1, "Expected 1 remaining ask level");
    CHECK(snap.asks[0].qty == 65 && snap.asks[0].order_count == 1, "S2 should have 65 remaining");
    PASS("FIFO Price-Time Priority");
}

void test_market_sweep_no_rest() {
    MatchingEngine engine;
    engine.submit_order_dollars("S1", "MM", "AMZN", "SELL", "LIMIT", 224.80, 100);
    engine.submit_order_dollars("S2", "MM", "AMZN", "SELL", "LIMIT", 224.85, 200);

    // Market buy 500 sweeps both levels and cancels remaining 200 (never rests!)
    auto r = engine.submit_order_dollars("BM", "TRADER-04", "AMZN", "BUY", "MARKET", 0.0, 500);
    CHECK(r.fills.size() == 2, "Expected 2 sweep fills");
    CHECK(r.executed_qty == 300, "Expected 300 total swept");
    CHECK(r.order.remaining_qty == 200, "Expected 200 unfilled");
    CHECK(!r.rested, "Market order must NEVER rest on book");
    CHECK(r.order.status == OrderStatus::PARTIALLY_FILLED, "Partial market sweep status");

    auto snap = engine.get_order_book("AMZN", 10, 0.01);
    CHECK(snap.bids.empty() && snap.asks.empty(), "Book must be completely empty");

    // Market buy against empty book cancels cleanly
    auto r2 = engine.submit_order_dollars("BM2", "TRADER-04", "AMZN", "BUY", "MARKET", 0.0, 50);
    CHECK(r2.executed_qty == 0 && !r2.rested, "Empty book market order must not rest");
    CHECK(r2.order.status == OrderStatus::CANCELLED, "Empty book market order must be CANCELLED");
    PASS("Market Order Sweep & Never-Rest");
}

void test_cancellation_and_l2_aggregation() {
    MatchingEngine engine;
    engine.submit_order_dollars("B1", "U1", "AAPL", "BUY", "LIMIT", 234.10, 100);
    engine.submit_order_dollars("B2", "U2", "AAPL", "BUY", "LIMIT", 234.10, 200);
    engine.submit_order_dollars("B3", "U3", "AAPL", "BUY", "LIMIT", 234.08, 150);
    engine.submit_order_dollars("S1", "U4", "AAPL", "SELL", "LIMIT", 234.12, 120);
    engine.submit_order_dollars("S2", "U5", "AAPL", "SELL", "LIMIT", 234.15, 180);

    bool cancelled = engine.cancel_order("AAPL", "B1");
    CHECK(cancelled, "Expected B1 cancel to succeed");
    bool double_cancel = engine.cancel_order("AAPL", "B1");
    CHECK(!double_cancel, "Second cancel of B1 must return false");

    auto snap = engine.get_order_book("AAPL", 10, 0.01);
    CHECK(snap.bids.size() == 2, "Expected 2 bid levels");
    CHECK(snap.bids[0].qty == 200 && snap.bids[0].order_count == 1, "Top bid qty after cancel");
    CHECK(snap.bids[1].cumulative_qty == 350, "Cumulative bid qty check");
    CHECK(std::fabs(snap.spread - 0.02) < 1e-6, "Spread should be $0.02");
    CHECK(std::fabs(snap.mid_price - 234.11) < 1e-6, "Mid price should be $234.11");

    // Tick size 0.05 aggregation
    auto snap05 = engine.get_order_book("AAPL", 10, 0.05);
    CHECK(snap05.bids.size() == 2, "Aggregated bids @0.05");
    CHECK(snap05.asks.size() == 1 && snap05.asks[0].qty == 300, "Aggregated asks @0.05 should combine 234.12 and 234.15 -> 234.15");

    // Telemetry check
    auto stats = engine.get_stats("AAPL");
    CHECK(stats.total_orders == 5, "Stats total_orders");
    CHECK(stats.total_cancels == 1, "Stats total_cancels");
    CHECK(stats.open_bid_orders == 2 && stats.open_ask_orders == 2, "Open orders count");
    CHECK(stats.last_latency_us >= 0.0, "Latency must be non-negative");
    PASS("Cancellation, L2 Aggregation & Telemetry");
}

int main() {
    std::cout << "=== APEX EXCHANGE C++20 Matching Engine Unit Tests ===\n";
    test_full_limit_fill();
    test_partial_fill_and_rest();
    test_fifo_price_time_priority();
    test_market_sweep_no_rest();
    test_cancellation_and_l2_aggregation();
    std::cout << "ALL " << tests_passed << " TEST SUITES PASSED.\n";
    return 0;
}
