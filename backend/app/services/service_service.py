from decimal import Decimal

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.cache import invalidate_prefix
from app.core.exceptions import AppException
from app.models.service import Service
from app.schemas.service import ServiceCreate, ServiceUpdate

SORT_COLUMNS = {
    "name": Service.name,
    "price": Service.price,
    "duration_minutes": Service.duration_minutes,
    "created_at": Service.created_at,
    "updated_at": Service.updated_at,
}


def _filters(
    *,
    q: str | None,
    category: str | None,
    min_price: Decimal | None,
    max_price: Decimal | None,
    force_active: bool,
    is_active: bool | None,
) -> list:
    conditions = []
    if force_active:
        conditions.append(Service.is_active.is_(True))
    elif is_active is not None:
        conditions.append(Service.is_active == is_active)
    if q:
        term = f"%{q.strip()}%"
        conditions.append(
            or_(
                Service.name.ilike(term),
                Service.description.ilike(term),
                Service.category.ilike(term),
            )
        )
    if category:
        conditions.append(func.lower(Service.category) == category.lower().strip())
    if min_price is not None:
        conditions.append(Service.price >= min_price)
    if max_price is not None:
        conditions.append(Service.price <= max_price)
    return conditions


def list_services(
    db: Session,
    *,
    q: str | None,
    category: str | None,
    min_price: Decimal | None,
    max_price: Decimal | None,
    force_active: bool,
    is_active: bool | None,
    page: int,
    page_size: int,
    sort_by: str,
    order: str,
) -> tuple[list[Service], int]:
    conditions = _filters(
        q=q,
        category=category,
        min_price=min_price,
        max_price=max_price,
        force_active=force_active,
        is_active=is_active,
    )
    total = (
        db.scalar(select(func.count()).select_from(Service).where(*conditions)) or 0
    )
    column = SORT_COLUMNS.get(sort_by, Service.created_at)
    ordering = column.asc() if order == "asc" else column.desc()
    items = list(
        db.scalars(
            select(Service)
            .where(*conditions)
            .order_by(ordering)
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
    )
    return items, total


def get_service(db: Session, service_id: int, *, include_inactive: bool = False) -> Service:
    service = db.get(Service, service_id)
    if service is None or (not include_inactive and not service.is_active):
        raise AppException(404, "Service not found", "service_not_found")
    return service


def create_service(db: Session, data: ServiceCreate) -> Service:
    service = Service(**data.model_dump())
    db.add(service)
    db.commit()
    db.refresh(service)
    invalidate_prefix("services:")
    return service


def update_service(db: Session, service: Service, data: ServiceUpdate) -> Service:
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(service, field, value)
    db.commit()
    db.refresh(service)
    invalidate_prefix("services:")
    return service


def deactivate_service(db: Session, service: Service) -> None:
    service.is_active = False
    db.commit()
    invalidate_prefix("services:")


def list_categories(db: Session) -> list[str]:
    rows = db.execute(
        select(Service.category)
        .where(Service.is_active.is_(True), Service.category.is_not(None))
        .distinct()
        .order_by(Service.category.asc())
    ).scalars()
    return [row for row in rows if row]
