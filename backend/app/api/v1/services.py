from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin, get_optional_user
from app.core.cache import cache_get_json, cache_set_json, make_cache_key
from app.db.session import get_db
from app.models.enums import Role
from app.models.service import Service
from app.models.user import User
from app.schemas.common import Page
from app.schemas.service import ServiceCreate, ServiceOut, ServiceUpdate
from app.services import service_service

router = APIRouter(prefix="/services", tags=["Services"])


def _page(items: list[Service], total: int, page: int, page_size: int) -> Page[ServiceOut]:
    pages = (total + page_size - 1) // page_size if total else 0
    return Page[ServiceOut](
        items=[ServiceOut.model_validate(service) for service in items],
        total=total,
        page=page,
        page_size=page_size,
        pages=pages,
    )


@router.get("", response_model=Page[ServiceOut], summary="Browse services")
def list_services(
    q: str | None = Query(default=None, max_length=100),
    category: str | None = Query(default=None, max_length=80),
    min_price: Decimal | None = Query(default=None, ge=0),
    max_price: Decimal | None = Query(default=None, ge=0),
    is_active: bool | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=12, ge=1, le=100),
    sort_by: Literal["name", "price", "duration_minutes", "created_at", "updated_at"] = (
        Query(default="created_at")
    ),
    order: Literal["asc", "desc"] = Query(default="desc"),
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_user),
) -> Page[ServiceOut]:
    is_admin = current_user is not None and current_user.role == Role.ADMIN
    cache_params = {
        "q": q,
        "category": category,
        "min_price": str(min_price) if min_price is not None else None,
        "max_price": str(max_price) if max_price is not None else None,
        "is_active": is_active,
        "page": page,
        "page_size": page_size,
        "sort_by": sort_by,
        "order": order,
        "admin": is_admin,
    }
    cache_key = make_cache_key("services:list", cache_params)
    cached = cache_get_json(cache_key)
    if cached is not None:
        return Page[ServiceOut].model_validate(cached)

    items, total = service_service.list_services(
        db,
        q=q,
        category=category,
        min_price=min_price,
        max_price=max_price,
        force_active=not is_admin,
        is_active=is_active,
        page=page,
        page_size=page_size,
        sort_by=sort_by,
        order=order,
    )
    result = _page(items, total, page, page_size)
    cache_set_json(cache_key, result.model_dump(mode="json"))
    return result


@router.get(
    "/categories", response_model=list[str], summary="List active service categories"
)
def list_categories(db: Session = Depends(get_db)) -> list[str]:
    return service_service.list_categories(db)


@router.get("/{service_id}", response_model=ServiceOut, summary="Get service details")
def get_service(
    service_id: int,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_user),
) -> Service:
    is_admin = current_user is not None and current_user.role == Role.ADMIN
    cache_key = f"services:detail:{service_id}:{int(is_admin)}"
    cached = cache_get_json(cache_key)
    if cached is not None:
        return ServiceOut.model_validate(cached)
    service = service_service.get_service(db, service_id, include_inactive=is_admin)
    cache_set_json(cache_key, ServiceOut.model_validate(service).model_dump(mode="json"))
    return service


@router.post(
    "",
    response_model=ServiceOut,
    status_code=status.HTTP_201_CREATED,
    summary="Create a service (admin only)",
)
def create_service(
    payload: ServiceCreate,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_admin),
) -> Service:
    return service_service.create_service(db, payload)


@router.patch(
    "/{service_id}",
    response_model=ServiceOut,
    summary="Update a service (admin only)",
)
def update_service(
    service_id: int,
    payload: ServiceUpdate,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_admin),
) -> Service:
    service = service_service.get_service(db, service_id, include_inactive=True)
    return service_service.update_service(db, service, payload)


@router.delete(
    "/{service_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    summary="Deactivate a service (admin only)",
)
def delete_service(
    service_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_admin),
) -> Response:
    service = service_service.get_service(db, service_id, include_inactive=True)
    service_service.deactivate_service(db, service)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
