import json
from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from app.services.ws_manager import ws_manager

router = APIRouter()


@router.websocket("/ws/stream")
async def websocket_stream(ws: WebSocket):
    await ws_manager.connect(ws)
    try:
        while True:
            raw = await ws.receive_text()
            try:
                msg = json.loads(raw)
            except Exception:
                continue

            action = str(msg.get("action", "")).lower()
            channels = msg.get("channels", [])
            if isinstance(channels, str):
                channels = [channels]
            if not isinstance(channels, list):
                channels = []

            if action == "subscribe" and channels:
                await ws_manager.subscribe(ws, [str(c) for c in channels])
            elif action == "unsubscribe" and channels:
                await ws_manager.unsubscribe(ws, [str(c) for c in channels])
            elif action == "ping":
                await ws.send_text(json.dumps({"type": "pong", "ts": msg.get("ts")}))
    except WebSocketDisconnect:
        await ws_manager.disconnect(ws)
    except Exception:
        await ws_manager.disconnect(ws)
