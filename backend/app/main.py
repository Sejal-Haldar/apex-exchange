from contextlib import asynccontextmanager
import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import BOT_ENABLED, CORS_ORIGINS
from app.database import AsyncSessionLocal, init_db
from app.routers import market, orders, portfolio, trades, ws
from app.services.engine_adapter import ENGINE_BACKEND, matching_engine
from app.services.liquidity_bot import liquidity_bot
from app.services.pubsub import event_bus
from app.services.seed import seed_database
from app.services.ws_manager import ws_manager

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("apex.main")


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("Starting APEX EXCHANGE backend (matching engine: %s)...", ENGINE_BACKEND)
    await init_db()
    async with AsyncSessionLocal() as session:
        await seed_database(session)

    await event_bus.connect()
    event_bus.subscribe_local(ws_manager.dispatch_event)

    await liquidity_bot.seed_books()
    if BOT_ENABLED:
        await liquidity_bot.start()
        logger.info("Background institutional liquidity bot started.")

    yield

    await liquidity_bot.stop()
    await event_bus.close()
    logger.info("APEX EXCHANGE backend shutdown complete.")


app = FastAPI(
    title="APEX EXCHANGE API",
    description="Institutional Stock Trading Platform & C++20 Order Matching Engine",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS if CORS_ORIGINS else ["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(market.router)
app.include_router(orders.router)
app.include_router(trades.router)
app.include_router(portfolio.router)
app.include_router(ws.router)


@app.get("/api/v1/health")
async def health():
    stats = matching_engine.get_stats("AAPL")
    return {
        "status": "ok",
        "service": "apex-exchange-backend",
        "engine_backend": ENGINE_BACKEND,
        "pubsub_backend": event_bus.backend_name,
        "sample_latency_us": round(float(stats.last_latency_us), 2),
        "symbols": matching_engine.symbols(),
    }
