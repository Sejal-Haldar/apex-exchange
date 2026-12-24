# APEX EXCHANGE
*Precision Trading. Engineered Performance.*

End-to-end institutional stock trading platform and deterministic Price-Time Priority (FIFO) order matching engine built as a single monorepo.

## Monorepo Layout
- `/engine` — **C++20 Limit Order Book & Matching Engine** (CMake + `pybind11` Python bindings + standalone unit tests).
- `/backend` — **Python FastAPI** REST API + WebSocket server, SQLAlchemy 2.0 async (PostgreSQL / SQLite fallback), Redis Pub/Sub & cache (in-memory fallback), and background institutional liquidity simulator.
- `/frontend` — **React 18 + TypeScript + Vite + Tailwind CSS** institutional web terminal (`lightweight-charts`, `echarts`, `zustand`, `react-router-dom`) matching the 6 Stitch HTML prototypes in `/stitch-reference/`.
- `/stitch-reference` — Original 6 Stitch HTML visual prototypes.
- `/docker-compose.yml` — Full production orchestration (`postgres`, `redis`, `backend` with compiled C++20 `apex_engine`, `frontend`).

## Quick Start — Production (Docker Compose)
```bash
docker compose up --build
```
- **Frontend:** http://localhost:3000
- **Backend API & Docs:** http://localhost:8000/docs
- **Health Check:** http://localhost:8000/api/v1/health (`engine_backend: "cpp20"`, `pubsub_backend: "redis"`)

## Quick Start — Zero-Infra Local Development
When PostgreSQL, Redis, or a C++20 compiler are not installed locally, the backend automatically uses async SQLite (`apex_exchange.db`), in-memory Pub/Sub/cache, and a pure-Python FIFO Price-Time Priority matching engine mirror (`python-fifo-mirror`) with identical semantics.

**1. Backend:**
```powershell
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

**2. Frontend:**
```powershell
cd frontend
npm run dev
```
Open http://localhost:5173

## C++20 Matching Engine Tests
With CMake (Linux/macOS/Windows MSVC):
```bash
cd engine
cmake -S . -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build
ctest --test-dir build --output-on-failure
```
With legacy MinGW.org GCC 6.3.0 (single-threaded test mode):
```powershell
cd engine
g++ -std=c++14 -O2 -Wall -Wextra -DAPEX_SINGLE_THREADED -Iinclude src/order_book.cpp src/matching_engine.cpp tests/test_order_book.cpp -o tests/test_order_book.exe
.\tests\test_order_book.exe
```

## Key Routes
- `/` — Trading Dashboard (indices with sparklines, portfolio KPIs, candlestick chart, watchlist, recent fills)
- `/trade` — Zero-scroll 3-panel Trading Terminal (watchlist, chart/blotter, live order entry ticket)
- `/order-book` — Symmetric dual-column L2 Order Book, ECharts depth chart, live Time & Sales tape
- `/my-orders` — Order management blotter with status tabs, search, side filter, single & bulk cancel
- `/portfolio` — KPI cards, Equity Curve / Daily P&L toggle, Asset Allocation donut, active holdings
- `/trade-history` — Execution audit log with search, date range pills, date picker, CSV export
