from datetime import datetime, timedelta, timezone

import bcrypt
import jwt

from app.core.config import settings
from app.core.exceptions import AppException

WWW_AUTH_HEADERS = {"WWW-Authenticate": "Bearer"}


def hash_password(password: str) -> str:
    encoded = password.encode("utf-8")
    if len(encoded) > 72:
        raise ValueError("Password must be at most 72 bytes long")
    return bcrypt.hashpw(encoded, bcrypt.gensalt(rounds=12)).decode("utf-8")


def verify_password(plain_password: str, hashed_password: str) -> bool:
    try:
        return bcrypt.checkpw(
            plain_password.encode("utf-8"), hashed_password.encode("utf-8")
        )
    except (ValueError, TypeError):
        return False


def create_access_token(subject: str, role: str) -> tuple[str, int]:
    now = datetime.now(timezone.utc)
    expires_at = now + timedelta(minutes=settings.access_token_expire_minutes)
    payload = {
        "sub": subject,
        "role": role,
        "type": "access",
        "iat": now,
        "exp": expires_at,
    }
    token = jwt.encode(payload, settings.secret_key, algorithm=settings.algorithm)
    return token, int((expires_at - now).total_seconds())


def decode_access_token(token: str) -> dict:
    try:
        payload = jwt.decode(
            token, settings.secret_key, algorithms=[settings.algorithm]
        )
    except jwt.ExpiredSignatureError as exc:
        raise AppException(
            401, "Token has expired", "token_expired", headers=WWW_AUTH_HEADERS
        ) from exc
    except jwt.PyJWTError as exc:
        raise AppException(
            401, "Invalid authentication token", "invalid_token", headers=WWW_AUTH_HEADERS
        ) from exc

    if payload.get("type") != "access" or not payload.get("sub"):
        raise AppException(
            401, "Invalid authentication token", "invalid_token", headers=WWW_AUTH_HEADERS
        )
    return payload
