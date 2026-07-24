from __future__ import annotations

import json
from typing import Any

import redis.asyncio as redis

from app.config import settings

_redis: redis.Redis | None = None


async def get_redis() -> redis.Redis:
    global _redis
    if _redis is None:
        _redis = redis.from_url(settings.redis_url, decode_responses=True)
    return _redis


async def close_redis() -> None:
    global _redis
    if _redis is not None:
        await _redis.aclose()
        _redis = None


def invite_key(token: str) -> str:
    return f"invite:{token}"


def session_key(interview_id: str) -> str:
    return f"session:{interview_id}"


def ratelimit_key(token: str, bucket: str) -> str:
    return f"ratelimit:{bucket}:{token}"


async def save_json(key: str, data: dict[str, Any], ttl: int | None = None) -> None:
    r = await get_redis()
    payload = json.dumps(data)
    if ttl:
        await r.set(key, payload, ex=ttl)
    else:
        await r.set(key, payload)


async def load_json(key: str) -> dict[str, Any] | None:
    r = await get_redis()
    raw = await r.get(key)
    if not raw:
        return None
    return json.loads(raw)


async def check_rate_limit(token: str, bucket: str, limit: int, window_seconds: int = 60) -> bool:
    """Returns True if allowed, False if rate limited."""
    r = await get_redis()
    key = ratelimit_key(token, bucket)
    count = await r.incr(key)
    if count == 1:
        await r.expire(key, window_seconds)
    return count <= limit
