import logging
from typing import Any, Iterable

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.core.exceptions import AppException
from app.models.enums import Role
from app.models.notification import Notification
from app.models.user import User
from app.realtime import manager
from app.schemas.notification import NotificationOut

logger = logging.getLogger("sboms.notifications")


def notify_users(
    db: Session,
    user_ids: Iterable[int],
    *,
    type: str,
    title: str,
    body: str,
    data: dict[str, Any] | None = None,
) -> list[Notification]:
    target_ids = sorted({int(user_id) for user_id in user_ids})
    if not target_ids:
        return []

    notifications = [
        Notification(
            user_id=user_id,
            type=type,
            title=title,
            body=body,
            data=data,
        )
        for user_id in target_ids
    ]
    db.add_all(notifications)
    try:
        db.commit()
    except Exception:  # noqa: BLE001 - notifications must never break the core flow
        db.rollback()
        logger.exception("Failed to persist notifications")
        return []

    for notification in notifications:
        db.refresh(notification)
        payload = NotificationOut.model_validate(notification).model_dump(mode="json")
        manager.publish(
            [notification.user_id],
            {"type": "notification", "notification": payload},
        )
    return notifications


def admin_ids(db: Session) -> list[int]:
    return list(
        db.scalars(
            select(User.id).where(User.role == Role.ADMIN, User.is_active.is_(True))
        ).all()
    )


def notify_admins(
    db: Session,
    *,
    type: str,
    title: str,
    body: str,
    data: dict[str, Any] | None = None,
) -> list[Notification]:
    return notify_users(
        db, admin_ids(db), type=type, title=title, body=body, data=data
    )


def list_notifications(
    db: Session, user_id: int, *, limit: int = 30, offset: int = 0
) -> tuple[list[Notification], int]:
    limit = max(1, min(limit, 100))
    items = list(
        db.scalars(
            select(Notification)
            .where(Notification.user_id == user_id)
            .order_by(Notification.created_at.desc(), Notification.id.desc())
            .limit(limit)
            .offset(offset)
        ).all()
    )
    unread = db.scalar(
        select(func.count())
        .select_from(Notification)
        .where(Notification.user_id == user_id, Notification.is_read.is_(False))
    )
    return items, int(unread or 0)


def mark_read(db: Session, user_id: int, notification_id: int) -> Notification:
    notification = db.get(Notification, notification_id)
    if notification is None or notification.user_id != user_id:
        raise AppException(404, "Notification not found", "notification_not_found")
    if not notification.is_read:
        notification.is_read = True
        db.commit()
        db.refresh(notification)
    return notification


def mark_all_read(db: Session, user_id: int) -> int:
    result = db.execute(
        update(Notification)
        .where(Notification.user_id == user_id, Notification.is_read.is_(False))
        .values(is_read=True)
    )
    db.commit()
    return int(result.rowcount or 0)
