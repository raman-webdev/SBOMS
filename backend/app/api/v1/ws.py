import logging
from typing import Any

from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect
from pydantic import ValidationError
from starlette.concurrency import run_in_threadpool

from app.api.deps import _resolve_user
from app.core.exceptions import AppException
from app.db.session import SessionLocal

session_factory = SessionLocal
from app.models.enums import Role
from app.models.user import User
from app.realtime import manager
from app.schemas.chat import ChatMessageCreate
from app.services import chat_service

logger = logging.getLogger("sboms.ws")

router = APIRouter(tags=["realtime"])


def _handle_chat_send(user_id: int, data: dict[str, Any]) -> None:
    with session_factory() as db:
        user = db.get(User, user_id)
        if user is None or not user.is_active:
            raise AppException(403, "Account is not active", "account_disabled")
        try:
            payload = ChatMessageCreate(body=data.get("body"))
        except ValidationError as exc:
            raise AppException(
                422, "Invalid message payload", "validation_error"
            ) from exc

        if user.role == Role.CUSTOMER:
            conversation = chat_service.customer_conversation_for(db, user)
        else:
            try:
                customer_id = int(data.get("customer_id"))
            except (TypeError, ValueError) as exc:
                raise AppException(
                    422, "customer_id is required for administrators", "invalid_customer"
                ) from exc
            conversation = chat_service.admin_conversation_for(db, customer_id)

        chat_service.create_message(db, conversation, user, payload.body)


def _handle_chat_read(user_id: int, data: dict[str, Any]) -> None:
    with session_factory() as db:
        user = db.get(User, user_id)
        if user is None or not user.is_active:
            raise AppException(403, "Account is not active", "account_disabled")

        if user.role == Role.CUSTOMER:
            conversation = chat_service.customer_conversation_for(db, user)
        else:
            try:
                customer_id = int(data.get("customer_id"))
            except (TypeError, ValueError) as exc:
                raise AppException(
                    422, "customer_id is required for administrators", "invalid_customer"
                ) from exc
            conversation = chat_service.admin_conversation_for(db, customer_id)

        chat_service.mark_conversation_read(db, conversation, user)


async def _send_error(websocket: WebSocket, code: str, detail: str) -> None:
    await websocket.send_json({"type": "error", "code": code, "detail": detail})


@router.websocket("/ws")
async def websocket_endpoint(
    websocket: WebSocket, token: str | None = Query(default=None)
) -> None:
    await websocket.accept()

    user_id: int | None = None
    role: str | None = None
    with session_factory() as db:
        try:
            user = _resolve_user(token, db)
        except AppException as exc:
            await websocket.close(code=4401, reason=exc.code)
            return
        user_id = user.id
        role = user.role.value

    await manager.connect(user_id, websocket)
    await websocket.send_json(
        {"type": "connected", "user_id": user_id, "role": role}
    )

    try:
        while True:
            data = await websocket.receive_json()
            if not isinstance(data, dict):
                await _send_error(websocket, "invalid_event", "Event must be an object")
                continue

            event_type = data.get("type")
            if event_type == "ping":
                await websocket.send_json({"type": "pong"})
                continue
            if event_type not in {"chat.send", "chat.read"}:
                await _send_error(websocket, "unknown_event", "Unsupported event type")
                continue

            handler = _handle_chat_send if event_type == "chat.send" else _handle_chat_read
            try:
                await run_in_threadpool(handler, user_id, data)
            except AppException as exc:
                await _send_error(websocket, exc.code, exc.detail)
            except Exception:  # noqa: BLE001 - keep the socket alive for other events
                logger.exception("WebSocket event failed user_id=%s type=%s", user_id, event_type)
                await _send_error(
                    websocket, "internal_error", "The message could not be processed"
                )
    except WebSocketDisconnect:
        pass
    finally:
        manager.disconnect(user_id, websocket)
