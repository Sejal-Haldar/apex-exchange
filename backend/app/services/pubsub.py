"""
Redis Pub/Sub + Cache wrapper with automatic in-memory asyncio fallback
when REDIS_URL is not configured or Redis is unavailable locally.
"""

from __future__ import annotations

import asyncio
import json
import logging
from typing import Any, Callable, Coroutine, Dict, List, Optional

from app.config import REDIS_URL

logger = logging.getLogger("apex.pubsub")


class EventBus:
    def __init__(self) -> None:
        self._redis = None
        self._pubsub = None
        self._use_redis = False
        self._cache: Dict[str, str] = {}
        self._subscribers: List[Callable[[str, Dict[str, Any]], Coroutine[Any, Any, None]]] = []

    @property
    def backend_name(self) -> str:
        return "redis" if self._use_redis else "in-memory"

    async def connect(self) -> None:
        if not REDIS_URL:
            logger.info("REDIS_URL not set; using in-memory Pub/Sub & cache fallback.")
            return
        try:
            import redis.asyncio as aioredis

            client = aioredis.from_url(REDIS_URL, decode_responses=True)
            await client.ping()
            self._redis = client
            self._use_redis = True
            logger.info("Connected to Redis at %s", REDIS_URL)
        except Exception as exc:
            logger.warning("Redis unavailable (%s); falling back to in-memory Pub/Sub.", exc)
            self._redis = None
            self._use_redis = False

    async def close(self) -> None:
        if self._redis is not None:
            await self._redis.close()
            self._redis = None
            self._use_redis = False

    def subscribe_local(
        self, handler: Callable[[str, Dict[str, Any]], Coroutine[Any, Any, None]]
    ) -> None:
        self._subscribers.append(handler)

    async def set_json(self, key: str, value: Any, ttl_sec: int = 300) -> None:
        payload = json.dumps(value)
        if self._use_redis and self._redis is not None:
            try:
                await self._redis.set(key, payload, ex=ttl_sec)
                return
            except Exception:
                pass
        self._cache[key] = payload

    async def get_json(self, key: str) -> Optional[Any]:
        if self._use_redis and self._redis is not None:
            try:
                raw = await self._redis.get(key)
                return json.loads(raw) if raw else None
            except Exception:
                pass
        raw = self._cache.get(key)
        return json.loads(raw) if raw else None

    async def publish(self, channel: str, data: Dict[str, Any]) -> None:
        if self._use_redis and self._redis is not None:
            try:
                await self._redis.publish(channel, json.dumps(data))
            except Exception as exc:
                logger.debug("Redis publish failed: %s", exc)
        # Always dispatch to local WebSocket handlers in this process
        for handler in list(self._subscribers):
            try:
                await handler(channel, data)
            except Exception as exc:
                logger.debug("Local subscriber error on %s: %s", channel, exc)


event_bus = EventBus()
