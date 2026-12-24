#include <pybind11/pybind11.h>
#include <pybind11/stl.h>

#include "apex/matching_engine.hpp"
#include "apex/types.hpp"

namespace py = pybind11;

PYBIND11_MODULE(apex_engine, m) {
    m.doc() = "APEX EXCHANGE C++20 Price-Time Priority (FIFO) Limit Order Book & Matching Engine";

    py::enum_<apex::Side>(m, "Side")
        .value("BUY", apex::Side::BUY)
        .value("SELL", apex::Side::SELL)
        .export_values();

    py::enum_<apex::OrderType>(m, "OrderType")
        .value("LIMIT", apex::OrderType::LIMIT)
        .value("MARKET", apex::OrderType::MARKET)
        .export_values();

    py::enum_<apex::OrderStatus>(m, "OrderStatus")
        .value("OPEN", apex::OrderStatus::OPEN)
        .value("PARTIALLY_FILLED", apex::OrderStatus::PARTIALLY_FILLED)
        .value("FILLED", apex::OrderStatus::FILLED)
        .value("CANCELLED", apex::OrderStatus::CANCELLED)
        .export_values();

    py::class_<apex::Order>(m, "Order")
        .def_readonly("order_id", &apex::Order::order_id)
        .def_readonly("user_id", &apex::Order::user_id)
        .def_readonly("symbol", &apex::Order::symbol)
        .def_readonly("side", &apex::Order::side)
        .def_readonly("type", &apex::Order::type)
        .def_readonly("price_cents", &apex::Order::price)
        .def_property_readonly("price", [](const apex::Order& o) { return static_cast<double>(o.price) / 100.0; })
        .def_readonly("quantity", &apex::Order::quantity)
        .def_readonly("remaining_qty", &apex::Order::remaining_qty)
        .def_readonly("timestamp_ns", &apex::Order::timestamp_ns)
        .def_readonly("sequence_id", &apex::Order::sequence_id)
        .def_property_readonly("status", [](const apex::Order& o) { return apex::to_string(o.status); });

    py::class_<apex::Fill>(m, "Fill")
        .def_readonly("buy_order_id", &apex::Fill::buy_order_id)
        .def_readonly("sell_order_id", &apex::Fill::sell_order_id)
        .def_readonly("buyer_user_id", &apex::Fill::buyer_user_id)
        .def_readonly("seller_user_id", &apex::Fill::seller_user_id)
        .def_readonly("symbol", &apex::Fill::symbol)
        .def_property_readonly("aggressor_side", [](const apex::Fill& f) { return apex::to_string(f.aggressor_side); })
        .def_readonly("price_cents", &apex::Fill::price)
        .def_property_readonly("price", [](const apex::Fill& f) { return static_cast<double>(f.price) / 100.0; })
        .def_readonly("quantity", &apex::Fill::quantity)
        .def_readonly("timestamp_ns", &apex::Fill::timestamp_ns)
        .def_readonly("sequence_id", &apex::Fill::sequence_id);

    py::class_<apex::ExecutionResult>(m, "ExecutionResult")
        .def_readonly("order", &apex::ExecutionResult::order)
        .def_readonly("fills", &apex::ExecutionResult::fills)
        .def_readonly("match_latency_us", &apex::ExecutionResult::match_latency_us)
        .def_readonly("sequence_id", &apex::ExecutionResult::sequence_id)
        .def_readonly("executed_qty", &apex::ExecutionResult::executed_qty)
        .def_property_readonly("avg_fill_price", [](const apex::ExecutionResult& r) { return static_cast<double>(r.avg_fill_price) / 100.0; })
        .def_readonly("rested", &apex::ExecutionResult::rested);

    py::class_<apex::DepthLevel>(m, "DepthLevel")
        .def_readonly("price", &apex::DepthLevel::price)
        .def_readonly("price_cents", &apex::DepthLevel::price_cents)
        .def_readonly("qty", &apex::DepthLevel::qty)
        .def_readonly("order_count", &apex::DepthLevel::order_count)
        .def_readonly("cumulative_qty", &apex::DepthLevel::cumulative_qty);

    py::class_<apex::L2Snapshot>(m, "L2Snapshot")
        .def_readonly("symbol", &apex::L2Snapshot::symbol)
        .def_readonly("bids", &apex::L2Snapshot::bids)
        .def_readonly("asks", &apex::L2Snapshot::asks)
        .def_readonly("spread", &apex::L2Snapshot::spread)
        .def_readonly("spread_bps", &apex::L2Snapshot::spread_bps)
        .def_readonly("mid_price", &apex::L2Snapshot::mid_price)
        .def_readonly("best_bid", &apex::L2Snapshot::best_bid)
        .def_readonly("best_ask", &apex::L2Snapshot::best_ask)
        .def_readonly("total_bid_qty", &apex::L2Snapshot::total_bid_qty)
        .def_readonly("total_ask_qty", &apex::L2Snapshot::total_ask_qty)
        .def_readonly("bid_pressure_pct", &apex::L2Snapshot::bid_pressure_pct)
        .def_readonly("last_latency_us", &apex::L2Snapshot::last_latency_us)
        .def_readonly("sequence_id", &apex::L2Snapshot::sequence_id)
        .def_readonly("timestamp_ns", &apex::L2Snapshot::timestamp_ns);

    py::class_<apex::EngineStats>(m, "EngineStats")
        .def_readonly("symbol", &apex::EngineStats::symbol)
        .def_readonly("total_orders", &apex::EngineStats::total_orders)
        .def_readonly("total_fills", &apex::EngineStats::total_fills)
        .def_readonly("total_cancels", &apex::EngineStats::total_cancels)
        .def_readonly("open_bid_orders", &apex::EngineStats::open_bid_orders)
        .def_readonly("open_ask_orders", &apex::EngineStats::open_ask_orders)
        .def_readonly("last_latency_us", &apex::EngineStats::last_latency_us)
        .def_readonly("avg_latency_us", &apex::EngineStats::avg_latency_us)
        .def_readonly("min_latency_us", &apex::EngineStats::min_latency_us)
        .def_readonly("max_latency_us", &apex::EngineStats::max_latency_us)
        .def_readonly("sequence_id", &apex::EngineStats::sequence_id)
        .def_readonly("best_bid", &apex::EngineStats::best_bid)
        .def_readonly("best_ask", &apex::EngineStats::best_ask)
        .def_readonly("spread", &apex::EngineStats::spread)
        .def_readonly("mid_price", &apex::EngineStats::mid_price);

    py::class_<apex::MatchingEngine>(m, "MatchingEngine")
        .def(py::init<>())
        .def("submit_order",
             &apex::MatchingEngine::submit_order_dollars,
             py::arg("order_id"),
             py::arg("user_id"),
             py::arg("symbol"),
             py::arg("side"),
             py::arg("order_type"),
             py::arg("price"),
             py::arg("quantity"),
             py::arg("timestamp_ns") = 0)
        .def("cancel_order",
             &apex::MatchingEngine::cancel_order,
             py::arg("symbol"),
             py::arg("order_id"))
        .def("get_order_book",
             &apex::MatchingEngine::get_order_book,
             py::arg("symbol"),
             py::arg("depth") = 15,
             py::arg("tick_size") = 0.01)
        .def("get_stats",
             &apex::MatchingEngine::get_stats,
             py::arg("symbol"))
        .def("symbols", &apex::MatchingEngine::symbols)
        .def("reset_symbol", &apex::MatchingEngine::reset_symbol, py::arg("symbol"));
}
