from datetime import datetime, timedelta, timezone

from app.api.v1 import ws as ws_module
from tests.conftest import TestingSessionLocal, future_iso


def _token(headers: dict[str, str]) -> str:
    return headers["Authorization"].split(" ", 1)[1]


def _receive_until(websocket, event_type: str, limit: int = 10) -> dict:
    for _ in range(limit):
        event = websocket.receive_json()
        if event.get("type") == event_type:
            return event
    raise AssertionError(f"Did not receive event {event_type}")


def test_customer_admin_chat_and_notifications(
    client, customer_user, admin_user, customer_headers, admin_headers
):
    conversation_response = client.get(
        "/api/v1/chat/conversation", headers=customer_headers
    )
    assert conversation_response.status_code == 200, conversation_response.text
    conversation_id = conversation_response.json()["conversation"]["id"]
    assert conversation_response.json()["messages"] == []

    sent = client.post(
        "/api/v1/chat/messages",
        headers=customer_headers,
        json={"body": "Hello, I need help with my booking."},
    )
    assert sent.status_code == 201, sent.text
    assert sent.json()["conversation_id"] == conversation_id

    admin_list = client.get(
        "/api/v1/admin/chat/conversations", headers=admin_headers
    )
    assert admin_list.status_code == 200, admin_list.text
    item = admin_list.json()[0]
    assert item["customer"]["id"] == customer_user.id
    assert item["unread_count"] == 1
    assert item["last_message"]["body"] == "Hello, I need help with my booking."

    admin_notifications = client.get("/api/v1/notifications", headers=admin_headers)
    assert admin_notifications.status_code == 200
    assert admin_notifications.json()["unread_count"] == 1
    assert admin_notifications.json()["items"][0]["type"] == "chat.message"

    detail = client.get(
        f"/api/v1/admin/chat/conversations/{customer_user.id}",
        headers=admin_headers,
    )
    assert detail.status_code == 200, detail.text
    assert len(detail.json()["messages"]) == 1
    assert detail.json()["conversation"]["unread_count"] == 0

    after_read = client.get("/api/v1/notifications", headers=admin_headers)
    assert after_read.json()["unread_count"] == 0

    reply = client.post(
        f"/api/v1/admin/chat/conversations/{customer_user.id}/messages",
        headers=admin_headers,
        json={"body": "Happy to help. What is the issue?"},
    )
    assert reply.status_code == 201, reply.text

    customer_notifications = client.get(
        "/api/v1/notifications", headers=customer_headers
    )
    assert customer_notifications.json()["unread_count"] == 1
    assert customer_notifications.json()["items"][0]["data"]["link"] == "/chat"

    customer_detail = client.get(
        "/api/v1/chat/conversation", headers=customer_headers
    )
    assert len(customer_detail.json()["messages"]) == 2
    assert customer_detail.json()["conversation"]["unread_count"] == 0


def test_chat_permissions_and_notification_read_flow(
    client, customer_user, admin_user, customer_headers, admin_headers, other_headers
):
    forbidden = client.get("/api/v1/admin/chat/conversations", headers=customer_headers)
    assert forbidden.status_code == 403
    assert forbidden.json()["code"] == "admin_required"

    forbidden_customer = client.get("/api/v1/chat/conversation", headers=admin_headers)
    assert forbidden_customer.status_code == 403
    assert forbidden_customer.json()["code"] == "customer_required"

    client.post(
        "/api/v1/chat/messages",
        headers=customer_headers,
        json={"body": "First message"},
    )
    client.post(
        "/api/v1/chat/messages",
        headers=customer_headers,
        json={"body": "Second message"},
    )

    feed = client.get("/api/v1/notifications", headers=admin_headers)
    assert feed.json()["unread_count"] == 2
    notification_id = feed.json()["items"][0]["id"]

    marked = client.post(
        f"/api/v1/notifications/{notification_id}/read", headers=admin_headers
    )
    assert marked.status_code == 200
    assert marked.json()["is_read"] is True
    assert (
        client.get("/api/v1/notifications", headers=admin_headers).json()[
            "unread_count"
        ]
        == 1
    )

    cleared = client.post("/api/v1/notifications/read-all", headers=admin_headers)
    assert cleared.json()["updated"] == 1
    assert (
        client.get("/api/v1/notifications", headers=admin_headers).json()[
            "unread_count"
        ]
        == 0
    )

    forbidden_detail = client.get(
        f"/api/v1/admin/chat/conversations/{customer_user.id}",
        headers=other_headers,
    )
    assert forbidden_detail.status_code == 403


def test_booking_events_create_notifications(
    client, customer_headers, admin_headers, service
):
    created = client.post(
        "/api/v1/bookings",
        headers=customer_headers,
        json={
            "service_id": service.id,
            "scheduled_at": future_iso(days=8),
            "notes": "Notification test",
        },
    )
    assert created.status_code == 201, created.text
    booking_id = created.json()["id"]

    customer_feed = client.get("/api/v1/notifications", headers=customer_headers)
    customer_events = customer_feed.json()["items"]
    assert any(
        item["type"] == "booking.created" and item["data"]["booking_id"] == booking_id
        for item in customer_events
    )

    admin_feed = client.get("/api/v1/notifications", headers=admin_headers)
    assert any(item["type"] == "booking.created" for item in admin_feed.json()["items"])

    cancelled = client.post(
        f"/api/v1/bookings/{booking_id}/cancel", headers=customer_headers
    )
    assert cancelled.status_code == 200, cancelled.text
    admin_feed = client.get("/api/v1/notifications", headers=admin_headers)
    assert any(item["type"] == "booking.cancelled" for item in admin_feed.json()["items"])


def test_websocket_chat_delivery(client, customer_user, admin_user, customer_headers, admin_headers, monkeypatch):
    monkeypatch.setattr(ws_module, "session_factory", TestingSessionLocal)

    with client.websocket_connect(
        f"/api/v1/ws?token={_token(customer_headers)}"
    ) as customer_ws:
        connected = customer_ws.receive_json()
        assert connected["type"] == "connected"
        assert connected["role"] == "CUSTOMER"

        with client.websocket_connect(
            f"/api/v1/ws?token={_token(admin_headers)}"
        ) as admin_ws:
            admin_connected = admin_ws.receive_json()
            assert admin_connected["type"] == "connected"
            assert admin_connected["role"] == "ADMIN"

            customer_ws.send_json(
                {"type": "chat.send", "body": "Realtime hello from customer"}
            )

            customer_event = _receive_until(customer_ws, "chat.message")
            assert customer_event["message"]["body"] == "Realtime hello from customer"
            assert customer_event["customer_id"] == customer_user.id

            admin_event = _receive_until(admin_ws, "chat.message")
            assert admin_event["message"]["id"] == customer_event["message"]["id"]
            admin_notification = _receive_until(admin_ws, "notification")
            assert admin_notification["notification"]["type"] == "chat.message"

            admin_ws.send_json(
                {
                    "type": "chat.send",
                    "customer_id": customer_user.id,
                    "body": "Realtime reply from admin",
                }
            )
            reply_event = _receive_until(customer_ws, "chat.message")
            assert reply_event["message"]["body"] == "Realtime reply from admin"

            customer_ws.send_json({"type": "chat.read"})
            read_event = _receive_until(admin_ws, "chat.read")
            assert read_event["reader_id"] == customer_user.id
            assert read_event["customer_id"] == customer_user.id

    history = client.get("/api/v1/chat/conversation", headers=customer_headers)
    bodies = [message["body"] for message in history.json()["messages"]]
    assert "Realtime hello from customer" in bodies
    assert "Realtime reply from admin" in bodies


def test_websocket_rejects_missing_token(client):
    try:
        with client.websocket_connect("/api/v1/ws") as websocket:
            websocket.receive_json()
    except Exception as exc:  # Starlette raises WebSocketDisconnect on close
        assert getattr(exc, "code", None) == 4401
    else:
        raise AssertionError("Expected the WebSocket connection to be rejected")
