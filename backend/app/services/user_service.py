from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.models.enums import Role
from app.models.user import User

SORT_COLUMNS = {
    "email": User.email,
    "full_name": User.full_name,
    "role": User.role,
    "created_at": User.created_at,
}


def list_users(
    db: Session,
    *,
    q: str | None,
    role: Role | None,
    is_active: bool | None,
    page: int,
    page_size: int,
    sort_by: str,
    order: str,
) -> tuple[list[User], int]:
    conditions = []
    if q:
        term = f"%{q.strip()}%"
        conditions.append(or_(User.email.ilike(term), User.full_name.ilike(term)))
    if role is not None:
        conditions.append(User.role == role)
    if is_active is not None:
        conditions.append(User.is_active == is_active)

    total = db.scalar(select(func.count()).select_from(User).where(*conditions)) or 0

    column = SORT_COLUMNS.get(sort_by, User.created_at)
    ordering = column.asc() if order == "asc" else column.desc()
    items = list(
        db.scalars(
            select(User)
            .where(*conditions)
            .order_by(ordering)
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
    )
    return items, total
