from datetime import datetime, timezone
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.enums import BookingStatus
from app.schemas.service import ServiceOut
from app.schemas.user import UserOut


class BookingCreate(BaseModel):
    service_id: int = Field(gt=0)
    scheduled_at: datetime
    notes: str | None = Field(default=None, max_length=1000)

    @field_validator("scheduled_at")
    @classmethod
    def validate_future_and_timezone(cls, value: datetime) -> datetime:
        if value.tzinfo is None:
            value = value.replace(tzinfo=timezone.utc)
        if value <= datetime.now(timezone.utc):
            raise ValueError("Booking time must be in the future")
        return value

    @field_validator("notes")
    @classmethod
    def strip_notes(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        return value or None


class BookingStatusUpdate(BaseModel):
    status: BookingStatus


class BookingOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    service_id: int
    scheduled_at: datetime
    status: BookingStatus
    notes: str | None
    price_at_booking: Decimal
    created_at: datetime
    updated_at: datetime
    service: ServiceOut
    user: UserOut
