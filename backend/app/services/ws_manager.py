"""
WebSocket connection manager with channel subscriptions, heartbeat latency,
and safe fan-out to connected clients.
"""

from __future__ import annotations

import asyncio
import json
import logging
import time
from typing import Any, Dict, Set

from fastapi import WebSocket

logger = logging.getLogger("apex.ws")


class WSManager:
    def __init__(self) -> None:
        self._clients: Dict[WebSocket, Set[str]] = {}
        self._lock = asyncio.Lock()

    async def connect(self, ws: WebSocket) -> None:
        await ws.accept()
        async with self._lock:
            self._clients[ws] = {"tickers", "user_orders"}
        await self._safe_send(
            ws,
            {
                "type": "connected",
                "message": "APEX EXCHANGE FIX 4.4 STREAM ONLINE",
                "ts": time.time(),
            },
        )

    async def disconnect(self, ws: WebSocket) -> None:
        async with self._lock:
            self._clients.pop(ws, None)

    async def subscribe(self, ws: WebSocket, channels: list[str]) -> None:
        async with self._lock:
            if ws in self._clients:
                for ch in channels:
                    self._clients[ws].add(ch)

    async def unsubscribe(self, ws: WebSocket, channels: list[str]) -> None:
        async with self._lock:
            if ws in self._clients:
                for ch in channels:
                    self._clients[ws].discard(ch)

    async def _safe_send(self, ws: WebSocket, payload: Dict[str, Any]) -> bool:
        try:
            await ws.send_text(json.dumps(payload))
            return True
        except Exception:
            return False

    async def dispatch_event(self, redis_channel: str, data: Dict[str, Any]) -> None:
        # Map Redis Pub/Sub channels to client subscription topics
        topic = redis_channel
        if redis_channel.startswith("channel:book:"):
            topic = "orderbook:" + redis_channel.removeprefix("channel:book:")
        elif redis_channel.startswith("channel:trades:"):
            topic = "trades:" + redis_channel.removeprefix("channel:trades:")
        elif redis_channel.startswith("channel:orders:"):
            topic = "user_orders"
        elif redis_channel == "channel:tickers":
            topic = "tickers"

        payload = {"channel": topic, **data}
        async with self._lock:
            targets = [ws for ws, subs in self._clients.items() if topic in subs or "*" in subs]

        dead: list[WebSocket] = []
        for ws in targets:
            ok = await self._safe_send(ws, payload)
            if not ok:
                dead.append(ws)
        if dead:
            async with self._lock:
                for ws in dead:
                    self._clients.pop(ws, None)

    async def broadcast_heartbeat(self, latency_ms: float) -> None:
        payload = {
            "channel": "heartbeat",
            "type": "heartbeat",
            "status": "MARKET_OPEN",
            "latency_ms": round(latency_ms, 2),
            "ts": time.time(),
        }
        async with self._lock:
            clients = list(self._clients.keys())
        dead: list[WebSocket] = []
        for ws in clients:
            if not await self._safe_send(ws, payload):
                dead.append(ws)
        if dead:
            async with self._lock:
                for ws in dead:
                    self._clients.pop(ws, None)


ws_manager = WSManager()
