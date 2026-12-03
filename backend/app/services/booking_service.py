from datetime import date, datetime, time, timezone

from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.core.exceptions import AppException
from app.models.booking import Booking
from app.models.enums import BookingStatus, Role
from app.models.service import Service
from app.models.user import User
from app.schemas.booking import BookingCreate
from app.services import notification_service, service_service

VALID_TRANSITIONS: dict[BookingStatus, set[BookingStatus]] = {
    BookingStatus.PENDING: {BookingStatus.CONFIRMED, BookingStatus.CANCELLED},
    BookingStatus.CONFIRMED: {BookingStatus.IN_PROGRESS, BookingStatus.CANCELLED},
    BookingStatus.IN_PROGRESS: {BookingStatus.COMPLETED},
    BookingStatus.COMPLETED: set(),
    BookingStatus.CANCELLED: set(),
}

SORT_COLUMNS = {
    "scheduled_at": Booking.scheduled_at,
    "created_at": Booking.created_at,
    "status": Booking.status,
}


def _base_query():
    return select(Booking).options(
        selectinload(Booking.service), selectinload(Booking.user)
    )


def get_booking(db: Session, booking_id: int) -> Booking:
    booking = db.scalar(_base_query().where(Booking.id == booking_id))
    if booking is None:
        raise AppException(404, "Booking not found", "booking_not_found")
    return booking


def _ensure_owner_or_admin(booking: Booking, user: User) -> None:
    if booking.user_id != user.id and user.role != Role.ADMIN:
        raise AppException(
            403, "You are not allowed to access this booking", "booking_forbidden"
        )


def create_booking(db: Session, user: User, data: BookingCreate) -> Booking:
    service = service_service.get_service(db, data.service_id)

    scheduled_at = data.scheduled_at
    if scheduled_at.tzinfo is None:
        scheduled_at = scheduled_at.replace(tzinfo=timezone.utc)
    if scheduled_at <= datetime.now(timezone.utc):
        raise AppException(
            422, "Booking time must be in the future", "invalid_booking_time"
        )

    booking = Booking(
        user_id=user.id,
        service_id=service.id,
        scheduled_at=scheduled_at,
        notes=data.notes,
        price_at_booking=service.price,
        status=BookingStatus.PENDING,
    )
    db.add(booking)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise AppException(
            409,
            "This service is already booked for the selected time slot",
            "slot_unavailable",
        ) from exc

    booking = get_booking(db, booking.id)
    notification_service.notify_users(
        db,
        [booking.user_id],
        type="booking.created",
        title="Booking received",
        body=f"Your booking for {booking.service.name} is pending confirmation.",
        data={"booking_id": booking.id, "link": "/bookings"},
    )
    notification_service.notify_admins(
        db,
        type="booking.created",
        title="New booking created",
        body=f"{user.full_name} booked {booking.service.name}.",
        data={"booking_id": booking.id, "link": "/admin/bookings"},
    )
    return get_booking(db, booking.id)


def list_bookings(
    db: Session,
    *,
    user: User | None,
    status: BookingStatus | None,
    date_from: date | None,
    date_to: date | None,
    user_id: int | None,
    service_id: int | None,
    q: str | None,
    page: int,
    page_size: int,
    sort_by: str,
    order: str,
) -> tuple[list[Booking], int]:
    conditions = []
    if user is not None:
        conditions.append(Booking.user_id == user.id)
    if user_id is not None:
        conditions.append(Booking.user_id == user_id)
    if service_id is not None:
        conditions.append(Booking.service_id == service_id)
    if status is not None:
        conditions.append(Booking.status == status)
    if date_from is not None:
        conditions.append(
            Booking.scheduled_at >= datetime.combine(date_from, time.min, timezone.utc)
        )
    if date_to is not None:
        conditions.append(
            Booking.scheduled_at <= datetime.combine(date_to, time.max, timezone.utc)
        )
    if q:
        term = f"%{q.strip()}%"
        conditions.append(
            or_(
                Booking.user.has(User.email.ilike(term)),
                Booking.user.has(User.full_name.ilike(term)),
                Booking.service.has(Service.name.ilike(term)),
            )
        )

    total = (
        db.scalar(select(func.count()).select_from(Booking).where(*conditions)) or 0
    )
    column = SORT_COLUMNS.get(sort_by, Booking.scheduled_at)
    ordering = column.asc() if order == "asc" else column.desc()
    items = list(
        db.scalars(
            _base_query()
            .where(*conditions)
            .order_by(ordering)
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
    )
    return items, total


def cancel_booking(db: Session, booking: Booking, user: User) -> Booking:
    _ensure_owner_or_admin(booking, user)
    if booking.status not in (BookingStatus.PENDING, BookingStatus.CONFIRMED):
        raise AppException(
            409,
            f"A booking in {booking.status.value} status cannot be cancelled",
            "invalid_status_transition",
        )
    booking.status = BookingStatus.CANCELLED
    db.commit()
    booking = get_booking(db, booking.id)

    if user.role == Role.ADMIN:
        notification_service.notify_users(
            db,
            [booking.user_id],
            type="booking.cancelled",
            title="Booking cancelled",
            body=(
                f"Your booking for {booking.service.name} was cancelled by an "
                "administrator."
            ),
            data={"booking_id": booking.id, "link": "/bookings"},
        )
    else:
        notification_service.notify_admins(
            db,
            type="booking.cancelled",
            title="Booking cancelled",
            body=f"{user.full_name} cancelled {booking.service.name}.",
            data={"booking_id": booking.id, "link": "/admin/bookings"},
        )
    return get_booking(db, booking.id)


def update_status(
    db: Session, booking: Booking, new_status: BookingStatus
) -> Booking:
    if booking.status == new_status:
        raise AppException(
            409,
            f"Booking is already {new_status.value}",
            "status_unchanged",
        )
    allowed = VALID_TRANSITIONS.get(booking.status, set())
    if new_status not in allowed:
        raise AppException(
            409,
            f"Cannot change booking from {booking.status.value} to {new_status.value}",
            "invalid_status_transition",
        )
    booking.status = new_status
    db.commit()
    booking = get_booking(db, booking.id)

    notification_service.notify_users(
        db,
        [booking.user_id],
        type="booking.status",
        title=f"Booking {new_status.value}",
        body=f"Your booking for {booking.service.name} is now {new_status.value}.",
        data={
            "booking_id": booking.id,
            "status": new_status.value,
            "link": "/bookings",
        },
    )
    return get_booking(db, booking.id)


def get_stats(db: Session) -> dict:
    now = datetime.now(timezone.utc)
    bookings_by_status = {
        status.value: count
        for status, count in db.execute(
            select(Booking.status, func.count()).group_by(Booking.status)
        ).all()
    }
    return {
        "total_users": db.scalar(select(func.count()).select_from(User)) or 0,
        "total_services": db.scalar(select(func.count()).select_from(Service)) or 0,
        "active_services": db.scalar(
            select(func.count()).select_from(Service).where(Service.is_active.is_(True))
        )
        or 0,
        "total_bookings": db.scalar(select(func.count()).select_from(Booking)) or 0,
        "bookings_by_status": bookings_by_status,
        "upcoming_bookings": db.scalar(
            select(func.count())
            .select_from(Booking)
            .where(
                Booking.scheduled_at >= now,
                Booking.status.in_(
                    [
                        BookingStatus.PENDING,
                        BookingStatus.CONFIRMED,
                        BookingStatus.IN_PROGRESS,
                    ]
                ),
            )
        )
        or 0,
    }
