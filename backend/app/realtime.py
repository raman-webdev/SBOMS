import asyncio
import logging
from collections import defaultdict
from typing import Any

from fastapi import WebSocket

logger = logging.getLogger("sboms.realtime")


class ConnectionManager:
    """Tracks authenticated WebSocket connections and pushes events to users."""

    def __init__(self) -> None:
        self._connections: dict[int, set[WebSocket]] = defaultdict(set)
        self._loop: asyncio.AbstractEventLoop | None = None

    def bind_loop(self, loop: asyncio.AbstractEventLoop) -> None:
        self._loop = loop

    async def connect(self, user_id: int, websocket: WebSocket) -> None:
        self._connections[user_id].add(websocket)

    def disconnect(self, user_id: int, websocket: WebSocket) -> None:
        sockets = self._connections.get(user_id)
        if not sockets:
            return
        sockets.discard(websocket)
        if not sockets:
            self._connections.pop(user_id, None)

    def has_connections(self, user_ids: set[int]) -> bool:
        return any(self._connections.get(user_id) for user_id in user_ids)

    async def send_to_users(
        self, user_ids: set[int], payload: dict[str, Any]
    ) -> None:
        stale: list[tuple[int, WebSocket]] = []
        for user_id in list(user_ids):
            for websocket in list(self._connections.get(user_id, set())):
                try:
                    await websocket.send_json(payload)
                except Exception:  # noqa: BLE001 - a dead socket must not break fan-out
                    stale.append((user_id, websocket))
        for user_id, websocket in stale:
            self.disconnect(user_id, websocket)

    def publish(self, user_ids: set[int] | list[int], payload: dict[str, Any]) -> None:
        targets = {int(user_id) for user_id in user_ids}
        if not targets or not self.has_connections(targets):
            return

        coroutine = self.send_to_users(targets, payload)
        loop = self._loop
        if loop is not None and loop.is_running():
            try:
                asyncio.run_coroutine_threadsafe(coroutine, loop)
                return
            except RuntimeError:
                coroutine.close()
                return

        try:
            running_loop = asyncio.get_running_loop()
        except RuntimeError:
            coroutine.close()
            return
        running_loop.create_task(coroutine)

    async def close_all(self) -> None:
        for user_id, sockets in list(self._connections.items()):
            for websocket in list(sockets):
                try:
                    await websocket.close()
                except Exception:  # noqa: BLE001
                    pass
                self.disconnect(user_id, websocket)


manager = ConnectionManager()
