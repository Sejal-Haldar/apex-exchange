import os
from pathlib import Path
from dotenv import load_dotenv

load_dotenv()

BASE_DIR = Path(__file__).resolve().parent.parent

DATABASE_URL = os.getenv(
    "DATABASE_URL",
    f"sqlite+aiosqlite:///{(BASE_DIR / 'apex_exchange.db').as_posix()}",
)

REDIS_URL = os.getenv("REDIS_URL", "")
CORS_ORIGINS = [
    o.strip()
    for o in os.getenv(
        "CORS_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000",
    ).split(",")
    if o.strip()
]

DEFAULT_TRADER_CODE = os.getenv("DEFAULT_TRADER_CODE", "TRADER-04")
FEE_RATE = 0.0002  # 2 bps
INR_TO_USD = 194070.0 / (13050.0 * 1248.60)  # Exact parity with portfolio.html (~0.01191)
BOT_ENABLED = os.getenv("BOT_ENABLED", "true").lower() in ("1", "true", "yes")
BOT_MIN_INTERVAL_MS = int(os.getenv("BOT_MIN_INTERVAL_MS", "500"))
BOT_MAX_INTERVAL_MS = int(os.getenv("BOT_MAX_INTERVAL_MS", "1400"))
