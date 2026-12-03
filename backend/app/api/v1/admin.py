from datetime import date
from typing import Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin
from app.db.session import get_db
from app.models.booking import Booking
from app.models.enums import BookingStatus
from app.models.user import User
from app.schemas.booking import BookingOut, BookingStatusUpdate
from app.schemas.common import Page
from app.services import booking_service

router = APIRouter(
    prefix="/admin", tags=["Admin"], dependencies=[Depends(get_current_admin)]
)


def _page(items: list[Booking], total: int, page: int, page_size: int) -> Page[BookingOut]:
    pages = (total + page_size - 1) // page_size if total else 0
    return Page[BookingOut](
        items=[BookingOut.model_validate(booking) for booking in items],
        total=total,
        page=page,
        page_size=page_size,
        pages=pages,
    )


@router.get("/bookings", response_model=Page[BookingOut], summary="List all bookings")
def list_all_bookings(
    status_filter: BookingStatus | None = Query(default=None, alias="status"),
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    user_id: int | None = Query(default=None, gt=0),
    service_id: int | None = Query(default=None, gt=0),
    q: str | None = Query(default=None, max_length=120),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=100),
    sort_by: Literal["scheduled_at", "created_at", "status"] = Query(
        default="scheduled_at"
    ),
    order: Literal["asc", "desc"] = Query(default="desc"),
    db: Session = Depends(get_db),
) -> Page[BookingOut]:
    items, total = booking_service.list_bookings(
        db,
        user=None,
        status=status_filter,
        date_from=date_from,
        date_to=date_to,
        user_id=user_id,
        service_id=service_id,
        q=q,
        page=page,
        page_size=page_size,
        sort_by=sort_by,
        order=order,
    )
    return _page(items, total, page, page_size)


@router.get(
    "/bookings/{booking_id}",
    response_model=BookingOut,
    summary="Get any booking's details",
)
def get_booking(booking_id: int, db: Session = Depends(get_db)) -> Booking:
    return booking_service.get_booking(db, booking_id)


@router.patch(
    "/bookings/{booking_id}/status",
    response_model=BookingOut,
    summary="Update a booking status",
)
def update_booking_status(
    booking_id: int,
    payload: BookingStatusUpdate,
    db: Session = Depends(get_db),
) -> Booking:
    booking = booking_service.get_booking(db, booking_id)
    return booking_service.update_status(db, booking, payload.status)


@router.get("/stats", summary="Admin dashboard statistics")
def get_stats(db: Session = Depends(get_db)) -> dict:
    return booking_service.get_stats(db)
