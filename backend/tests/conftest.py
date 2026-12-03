import os
import secrets

os.environ["CACHE_ENABLED"] = "false"
os.environ["SECRET_KEY"] = secrets.token_urlsafe(48)

from datetime import datetime, timedelta, timezone  # noqa: E402
from decimal import Decimal  # noqa: E402

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import create_engine  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

from app.core.security import hash_password  # noqa: E402
from app.db.base import Base  # noqa: E402
from app.db.session import get_db  # noqa: E402
from app import models as app_models  # noqa: E402,F401
from app.main import app as fastapi_app  # noqa: E402
from app.models import Booking, BookingStatus, Role, Service, User  # noqa: E402

engine = create_engine(
    "sqlite://",
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(
    bind=engine, autoflush=False, autocommit=False, expire_on_commit=False
)


def override_get_db():
    db = TestingSessionLocal()
    try:
        yield db
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


fastapi_app.dependency_overrides[get_db] = override_get_db


@pytest.fixture(autouse=True)
def clean_database():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    yield


@pytest.fixture
def db():
    session = TestingSessionLocal()
    try:
        yield session
    finally:
        session.close()


@pytest.fixture
def client():
    with TestClient(fastapi_app) as test_client:
        yield test_client


def make_user(db, *, email: str, password: str, role: Role, full_name: str) -> User:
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
    return user


@pytest.fixture
def admin_user(db):
    return make_user(
        db,
        email="admin@example.com",
        password="Admin123!",
        role=Role.ADMIN,
        full_name="Admin User",
    )


@pytest.fixture
def customer_user(db):
    return make_user(
        db,
        email="customer@example.com",
        password="Customer123!",
        role=Role.CUSTOMER,
        full_name="Customer User",
    )


@pytest.fixture
def other_customer(db):
    return make_user(
        db,
        email="other@example.com",
        password="Other123!",
        role=Role.CUSTOMER,
        full_name="Other Customer",
    )


def login_headers(client, email: str, password: str) -> dict[str, str]:
    response = client.post(
        "/api/v1/auth/login", data={"username": email, "password": password}
    )
    assert response.status_code == 200, response.text
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


@pytest.fixture
def admin_headers(client, admin_user):
    return login_headers(client, admin_user.email, "Admin123!")


@pytest.fixture
def customer_headers(client, customer_user):
    return login_headers(client, customer_user.email, "Customer123!")


@pytest.fixture
def other_headers(client, other_customer):
    return login_headers(client, other_customer.email, "Other123!")


@pytest.fixture
def service(db):
    item = Service(
        name="Deep Cleaning",
        description="Whole home deep cleaning",
        category="Cleaning",
        price=Decimal("120.00"),
        duration_minutes=180,
        is_active=True,
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return item


@pytest.fixture
def booking(db, customer_user, service):
    item = Booking(
        user_id=customer_user.id,
        service_id=service.id,
        scheduled_at=datetime.now(timezone.utc) + timedelta(days=5),
        status=BookingStatus.PENDING,
        notes="Please bring supplies",
        price_at_booking=service.price,
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return item


def future_iso(days: int = 7) -> str:
    return (datetime.now(timezone.utc) + timedelta(days=days)).isoformat()
