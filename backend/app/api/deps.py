from fastapi import Depends
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.exceptions import AppException
from app.core.security import WWW_AUTH_HEADERS, decode_access_token
from app.db.session import get_db
from app.models.enums import Role
from app.models.user import User

oauth2_scheme = OAuth2PasswordBearer(
    tokenUrl=f"{settings.api_v1_prefix}/auth/login", auto_error=False
)


def _resolve_user(token: str | None, db: Session) -> User:
    if not token:
        raise AppException(
            401,
            "Authentication required",
            "not_authenticated",
            headers=WWW_AUTH_HEADERS,
        )
    payload = decode_access_token(token)
    try:
        user_id = int(payload["sub"])
    except (KeyError, TypeError, ValueError) as exc:
        raise AppException(
            401, "Invalid authentication token", "invalid_token", headers=WWW_AUTH_HEADERS
        ) from exc

    user = db.get(User, user_id)
    if user is None:
        raise AppException(
            401, "User no longer exists", "user_not_found", headers=WWW_AUTH_HEADERS
        )
    if not user.is_active:
        raise AppException(403, "This account has been disabled", "account_disabled")
    return user


def get_current_user(
    token: str | None = Depends(oauth2_scheme), db: Session = Depends(get_db)
) -> User:
    return _resolve_user(token, db)


def get_optional_user(
    token: str | None = Depends(oauth2_scheme), db: Session = Depends(get_db)
) -> User | None:
    if not token:
        return None
    return _resolve_user(token, db)


def get_current_admin(user: User = Depends(get_current_user)) -> User:
    if user.role != Role.ADMIN:
        raise AppException(
            403, "Administrator access required", "admin_required"
        )
    return user
