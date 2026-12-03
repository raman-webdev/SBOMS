from datetime import date
from typing import Literal

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.booking import Booking
from app.models.enums import BookingStatus
from app.models.user import User
from app.schemas.booking import BookingCreate, BookingOut, BookingStatusUpdate
from app.schemas.common import Page
from app.services import booking_service

router = APIRouter(prefix="/bookings", tags=["Bookings"])


def _page(items: list[Booking], total: int, page: int, page_size: int) -> Page[BookingOut]:
    pages = (total + page_size - 1) // page_size if total else 0
    return Page[BookingOut](
        items=[BookingOut.model_validate(booking) for booking in items],
        total=total,
        page=page,
        page_size=page_size,
        pages=pages,
    )


@router.post(
    "",
    response_model=BookingOut,
    status_code=status.HTTP_201_CREATED,
    summary="Create a booking",
)
def create_booking(
    payload: BookingCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Booking:
    return booking_service.create_booking(db, current_user, payload)


@router.get(
    "",
    response_model=Page[BookingOut],
    summary="List the current user's bookings",
)
def list_my_bookings(
    status_filter: BookingStatus | None = Query(default=None, alias="status"),
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=100),
    sort_by: Literal["scheduled_at", "created_at", "status"] = Query(
        default="scheduled_at"
    ),
    order: Literal["asc", "desc"] = Query(default="desc"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Page[BookingOut]:
    items, total = booking_service.list_bookings(
        db,
        user=current_user,
        status=status_filter,
        date_from=date_from,
        date_to=date_to,
        user_id=None,
        service_id=None,
        q=None,
        page=page,
        page_size=page_size,
        sort_by=sort_by,
        order=order,
    )
    return _page(items, total, page, page_size)


@router.get("/{booking_id}", response_model=BookingOut, summary="Get booking details")
def get_booking(
    booking_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Booking:
    booking = booking_service.get_booking(db, booking_id)
    booking_service._ensure_owner_or_admin(booking, current_user)
    return booking


@router.post(
    "/{booking_id}/cancel",
    response_model=BookingOut,
    summary="Cancel an eligible booking",
)
def cancel_booking(
    booking_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Booking:
    booking = booking_service.get_booking(db, booking_id)
    return booking_service.cancel_booking(db, booking, current_user)


@router.patch(
    "/{booking_id}/status",
    response_model=BookingOut,
    summary="Update booking status (admin only)",
)
def update_booking_status(
    booking_id: int,
    payload: BookingStatusUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Booking:
    from app.core.exceptions import AppException
    from app.models.enums import Role

    if current_user.role != Role.ADMIN:
        raise AppException(403, "Administrator access required", "admin_required")
    booking = booking_service.get_booking(db, booking_id)
    return booking_service.update_status(db, booking, payload.status)
