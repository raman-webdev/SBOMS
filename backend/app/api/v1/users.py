from typing import Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin
from app.db.session import get_db
from app.models.enums import Role
from app.models.user import User
from app.schemas.common import Page
from app.schemas.user import UserOut
from app.services import user_service

router = APIRouter(prefix="/users", tags=["Users"])


def _page(items: list[User], total: int, page: int, page_size: int) -> Page[UserOut]:
    pages = (total + page_size - 1) // page_size if total else 0
    return Page[UserOut](
        items=[UserOut.model_validate(user) for user in items],
        total=total,
        page=page,
        page_size=page_size,
        pages=pages,
    )


@router.get(
    "",
    response_model=Page[UserOut],
    summary="List users (admin only)",
    dependencies=[Depends(get_current_admin)],
)
def list_users(
    q: str | None = Query(default=None, max_length=120),
    role: Role | None = Query(default=None),
    is_active: bool | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=100),
    sort_by: Literal["email", "full_name", "role", "created_at"] = Query(
        default="created_at"
    ),
    order: Literal["asc", "desc"] = Query(default="desc"),
    db: Session = Depends(get_db),
) -> Page[UserOut]:
    items, total = user_service.list_users(
        db,
        q=q,
        role=role,
        is_active=is_active,
        page=page,
        page_size=page_size,
        sort_by=sort_by,
        order=order,
    )
    return _page(items, total, page, page_size)
