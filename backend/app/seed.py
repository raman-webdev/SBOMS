"""Idempotent demo data seeding.

Run from the backend directory:  python -m app.seed
"""

from datetime import datetime, timedelta, timezone
from decimal import Decimal

from sqlalchemy import select

from app.core.config import settings
from app.core.security import hash_password
from app.db.base import utcnow
from app.db.session import SessionLocal
from app.models import (
    Booking,
    BookingStatus,
    ChatMessage,
    Conversation,
    Notification,
    Role,
    Service,
    User,
)
from app.services.auth_service import get_user_by_email

SERVICES = [
    {
        "name": "Deep Home Cleaning",
        "description": "Full-home deep cleaning including kitchen, bathrooms and living areas.",
        "category": "Cleaning",
        "price": Decimal("120.00"),
        "duration_minutes": 180,
    },
    {
        "name": "Express Car Wash",
        "description": "Exterior wash, vacuum and interior wipe-down in under an hour.",
        "category": "Automotive",
        "price": Decimal("35.00"),
        "duration_minutes": 45,
    },
    {
        "name": "Air Conditioner Service",
        "description": "Inspection, filter cleaning and gas top-up for split AC units.",
        "category": "Repairs",
        "price": Decimal("75.00"),
        "duration_minutes": 90,
    },
    {
        "name": "Personal Training Session",
        "description": "One-on-one strength and conditioning session with a certified trainer.",
        "category": "Fitness",
        "price": Decimal("50.00"),
        "duration_minutes": 60,
    },
    {
        "name": "Mobile Screen Replacement",
        "description": "Same-day smartphone screen replacement with a 90-day warranty.",
        "category": "Repairs",
        "price": Decimal("95.00"),
        "duration_minutes": 60,
    },
    {
        "name": "Event Photography",
        "description": "Three hours of event coverage with 50 edited high-resolution photos.",
        "category": "Events",
        "price": Decimal("250.00"),
        "duration_minutes": 180,
    },
    {
        "name": "Plumbing Inspection",
        "description": "Leak detection, pipe inspection and a written maintenance report.",
        "category": "Repairs",
        "price": Decimal("60.00"),
        "duration_minutes": 60,
    },
    {
        "name": "Garden Maintenance",
        "description": "Lawn mowing, hedge trimming and seasonal garden clean-up.",
        "category": "Cleaning",
        "price": Decimal("80.00"),
        "duration_minutes": 120,
    },
]


def get_or_create_user(db, *, email: str, password: str, full_name: str, role: Role) -> User:
    user = get_user_by_email(db, email)
    if user is None:
        user = User(
            email=email,
            full_name=full_name,
            hashed_password=hash_password(password),
            role=role,
            is_active=True,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
        print(f"created user {email}")
    return user


def seed() -> None:
    db = SessionLocal()
    try:
        admin = get_or_create_user(
            db,
            email=settings.seed_admin_email,
            password=settings.seed_admin_password,
            full_name="System Administrator",
            role=Role.ADMIN,
        )
        customer = get_or_create_user(
            db,
            email=settings.seed_customer_email,
            password=settings.seed_customer_password,
            full_name="Demo Customer",
            role=Role.CUSTOMER,
        )

        existing_services = {
            name for name in db.scalars(select(Service.name)).all()
        }
        for payload in SERVICES:
            if payload["name"] not in existing_services:
                db.add(Service(**payload))
        db.commit()

        if not db.scalar(select(Booking.id).where(Booking.user_id == customer.id)):
            services = list(
                db.scalars(select(Service).order_by(Service.id).limit(3)).all()
            )
            base = datetime.now(timezone.utc) + timedelta(days=3)
            for index, service in enumerate(services):
                status = (
                    BookingStatus.CONFIRMED if index == 0 else BookingStatus.PENDING
                )
                db.add(
                    Booking(
                        user_id=customer.id,
                        service_id=service.id,
                        scheduled_at=base + timedelta(days=index, hours=index * 2),
                        status=status,
                        notes="Demo booking created by seed script.",
                        price_at_booking=service.price,
                    )
                )
            db.commit()
            print("created demo bookings")

        conversation = db.scalar(
            select(Conversation).where(Conversation.customer_id == customer.id)
        )
        if conversation is None:
            now = utcnow()
            conversation = Conversation(customer_id=customer.id)
            db.add(conversation)
            db.flush()
            db.add_all(
                [
                    ChatMessage(
                        conversation_id=conversation.id,
                        sender_id=customer.id,
                        body=(
                            "Hi! I just booked a deep clean for this weekend. "
                            "Should I prepare anything in advance?"
                        ),
                        read_at=now - timedelta(minutes=180),
                        created_at=now - timedelta(minutes=200),
                    ),
                    ChatMessage(
                        conversation_id=conversation.id,
                        sender_id=admin.id,
                        body=(
                            "Thanks for booking! Please clear personal items from "
                            "surfaces and make sure our team can access the property."
                        ),
                        read_at=now - timedelta(minutes=130),
                        created_at=now - timedelta(minutes=150),
                    ),
                    ChatMessage(
                        conversation_id=conversation.id,
                        sender_id=customer.id,
                        body="Perfect, I will have everything ready. See you then!",
                        created_at=now - timedelta(minutes=20),
                    ),
                ]
            )
            db.commit()
            print("created demo conversation")

        if not db.scalar(
            select(Notification.id).where(Notification.user_id == customer.id)
        ):
            db.add_all(
                [
                    Notification(
                        user_id=customer.id,
                        type="welcome",
                        title="Welcome to SBOMS",
                        body="Browse services and book your next appointment in a few clicks.",
                        data={"link": "/services"},
                    ),
                    Notification(
                        user_id=customer.id,
                        type="booking.status",
                        title="Booking confirmed",
                        body="Your home cleaning booking has been confirmed.",
                        data={"link": "/bookings"},
                    ),
                    Notification(
                        user_id=admin.id,
                        type="chat.message",
                        title="New message from Demo Customer",
                        body="Perfect, I will have everything ready. See you then!",
                        data={"customer_id": customer.id, "link": "/admin/chat"},
                    ),
                ]
            )
            db.commit()
            print("created demo notifications")

        print(
            "seed complete\n"
            f"  admin:    {admin.email} / {settings.seed_admin_password}\n"
            f"  customer: {customer.email} / {settings.seed_customer_password}"
        )
    finally:
        db.close()


if __name__ == "__main__":
    seed()
