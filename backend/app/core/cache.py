import hashlib
import json
import logging
from typing import Any

from redis import Redis
from redis.exceptions import RedisError

from app.core.config import settings

logger = logging.getLogger("sboms.cache")

_client: Redis | None = None
_enabled = False


def init_cache() -> None:
    global _client, _enabled
    if not settings.cache_enabled:
        logger.info("Redis cache disabled by configuration")
        return
    try:
        _client = Redis.from_url(
            settings.redis_url,
            decode_responses=True,
            socket_connect_timeout=1,
            socket_timeout=1,
        )
        _client.ping()
        _enabled = True
        logger.info("Redis cache connected")
    except RedisError as exc:
        _client = None
        _enabled = False
        logger.warning("Redis unavailable, continuing without cache: %s", exc)


def close_cache() -> None:
    global _client, _enabled
    if _client is not None:
        try:
            _client.close()
        except RedisError:
            pass
    _client = None
    _enabled = False


def make_cache_key(prefix: str, params: dict[str, Any]) -> str:
    digest = hashlib.sha256(
        json.dumps(params, sort_keys=True, default=str).encode("utf-8")
    ).hexdigest()[:24]
    return f"{prefix}:{digest}"


def cache_get_json(key: str) -> Any | None:
    if not _enabled or _client is None:
        return None
    try:
        value = _client.get(key)
        return json.loads(value) if value else None
    except (RedisError, json.JSONDecodeError) as exc:
        logger.warning("Cache read failed for %s: %s", key, exc)
        return None


def cache_set_json(key: str, value: Any, ttl: int | None = None) -> None:
    if not _enabled or _client is None:
        return
    try:
        _client.setex(key, ttl or settings.cache_ttl_seconds, json.dumps(value, default=str))
    except RedisError as exc:
        logger.warning("Cache write failed for %s: %s", key, exc)


def invalidate_prefix(prefix: str) -> None:
    if not _enabled or _client is None:
        return
    try:
        keys = list(_client.scan_iter(match=f"{prefix}*", count=100))
        if keys:
            _client.delete(*keys)
    except RedisError as exc:
        logger.warning("Cache invalidation failed for %s: %s", prefix, exc)
