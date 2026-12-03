from datetime import datetime, timedelta, timezone
from decimal import Decimal

from app.models import Booking, BookingStatus, Service
from tests.conftest import future_iso


def _create_booking(client, headers, service_id, *, scheduled_at=None, notes="Test"):
    return client.post(
        "/api/v1/bookings",
        headers=headers,
        json={
            "service_id": service_id,
            "scheduled_at": scheduled_at or future_iso(),
            "notes": notes,
        },
    )


def test_create_booking_snapshots_price(client, customer_headers, service):
    response = _create_booking(client, customer_headers, service.id)
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["status"] == "PENDING"
    assert Decimal(body["price_at_booking"]) == service.price
    assert body["service"]["name"] == service.name
    assert body["user"]["email"] == "customer@example.com"


def test_booking_in_past_rejected(client, customer_headers, service):
    past = (datetime.now(timezone.utc) - timedelta(days=1)).isoformat()
    response = _create_booking(
        client, customer_headers, service.id, scheduled_at=past
    )
    assert response.status_code == 422
    assert response.json()["code"] == "validation_error"


def test_duplicate_active_slot_conflict(client, customer_headers, service):
    scheduled = future_iso(days=10)
    first = _create_booking(
        client, customer_headers, service.id, scheduled_at=scheduled
    )
    assert first.status_code == 201, first.text

    second = _create_booking(
        client, customer_headers, service.id, scheduled_at=scheduled
    )
    assert second.status_code == 409
    assert second.json()["code"] == "slot_unavailable"


def test_bookings_scoped_to_owner(client, customer_headers, other_headers, booking):
    other_list = client.get("/api/v1/bookings", headers=other_headers)
    assert other_list.status_code == 200
    assert other_list.json()["total"] == 0

    forbidden = client.get(f"/api/v1/bookings/{booking.id}", headers=other_headers)
    assert forbidden.status_code == 403
    assert forbidden.json()["code"] == "booking_forbidden"

    owner = client.get(f"/api/v1/bookings/{booking.id}", headers=customer_headers)
    assert owner.status_code == 200


def test_customer_can_cancel_pending_booking(client, customer_headers, booking):
    response = client.post(
        f"/api/v1/bookings/{booking.id}/cancel", headers=customer_headers
    )
    assert response.status_code == 200
    assert response.json()["status"] == "CANCELLED"


def test_completed_booking_cannot_be_cancelled(client, customer_headers, db, booking):
    booking.status = BookingStatus.COMPLETED
    db.commit()
    response = client.post(
        f"/api/v1/bookings/{booking.id}/cancel", headers=customer_headers
    )
    assert response.status_code == 409
    assert response.json()["code"] == "invalid_status_transition"


def test_admin_valid_status_lifecycle(client, admin_headers, booking):
    path = f"/api/v1/admin/bookings/{booking.id}/status"
    for status in ["CONFIRMED", "IN_PROGRESS", "COMPLETED"]:
        response = client.patch(path, json={"status": status}, headers=admin_headers)
        assert response.status_code == 200, response.text
        assert response.json()["status"] == status

    reopen = client.patch(path, json={"status": "PENDING"}, headers=admin_headers)
    assert reopen.status_code == 409
    assert reopen.json()["code"] == "invalid_status_transition"


def test_admin_cannot_skip_status(client, admin_headers, booking):
    response = client.patch(
        f"/api/v1/admin/bookings/{booking.id}/status",
        json={"status": "COMPLETED"},
        headers=admin_headers,
    )
    assert response.status_code == 409
    assert response.json()["code"] == "invalid_status_transition"


def test_customer_cannot_update_status(client, customer_headers, booking):
    response = client.patch(
        f"/api/v1/bookings/{booking.id}/status",
        json={"status": "CONFIRMED"},
        headers=customer_headers,
    )
    assert response.status_code == 403


def test_admin_booking_filters_and_stats(client, admin_headers, db, booking, service):
    other = Booking(
        user_id=booking.user_id,
        service_id=service.id,
        scheduled_at=datetime.now(timezone.utc) + timedelta(days=9),
        status=BookingStatus.CANCELLED,
        price_at_booking=service.price,
    )
    db.add(other)
    db.commit()

    by_status = client.get(
        "/api/v1/admin/bookings", params={"status": "CANCELLED"}, headers=admin_headers
    )
    assert by_status.status_code == 200
    assert by_status.json()["total"] == 1

    by_user = client.get(
        "/api/v1/admin/bookings",
        params={"user_id": booking.user_id, "q": "customer@example.com"},
        headers=admin_headers,
    )
    assert by_user.json()["total"] == 2

    stats = client.get("/api/v1/admin/stats", headers=admin_headers)
    assert stats.status_code == 200
    body = stats.json()
    assert body["total_bookings"] == 2
    assert body["bookings_by_status"]["CANCELLED"] == 1


def test_customer_cannot_access_admin_booking_list(client, customer_headers):
    response = client.get("/api/v1/admin/bookings", headers=customer_headers)
    assert response.status_code == 403
    assert response.json()["code"] == "admin_required"


def test_inactive_service_cannot_be_booked(client, customer_headers, db):
    service = Service(
        name="Retired Service",
        price=Decimal("10.00"),
        duration_minutes=30,
        is_active=False,
    )
    db.add(service)
    db.commit()
    db.refresh(service)

    response = _create_booking(client, customer_headers, service.id)
    assert response.status_code == 404
    assert response.json()["code"] == "service_not_found"


def test_cancelled_slot_can_be_rebooked(client, customer_headers, booking):
    cancelled = client.post(
        f"/api/v1/bookings/{booking.id}/cancel", headers=customer_headers
    )
    assert cancelled.status_code == 200

    rebooked = _create_booking(
        client,
        customer_headers,
        booking.service_id,
        scheduled_at=booking.scheduled_at.isoformat(),
    )
    assert rebooked.status_code == 201, rebooked.text
    assert rebooked.json()["status"] == "PENDING"
