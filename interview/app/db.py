from __future__ import annotations

import hashlib
import json
import secrets
import uuid
from typing import Any

import boto3
import psycopg
from psycopg.rows import dict_row

from app.config import settings


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def mint_token() -> str:
    return secrets.token_urlsafe(32)


def mint_interview_id() -> str:
    return str(uuid.uuid4())


def get_db() -> psycopg.Connection:
    return psycopg.connect(settings.database_url, row_factory=dict_row)


def get_sqs():
    kwargs: dict[str, Any] = {
        "region_name": settings.aws_region,
    }
    endpoint = (settings.aws_endpoint_url or "").strip()
    if endpoint:
        kwargs["endpoint_url"] = endpoint
    if settings.aws_access_key_id and settings.aws_secret_access_key:
        kwargs["aws_access_key_id"] = settings.aws_access_key_id
        kwargs["aws_secret_access_key"] = settings.aws_secret_access_key
    return boto3.client("sqs", **kwargs)


def enqueue_score_job(interview_id: str) -> None:
    if not settings.sqs_score_queue_url:
        raise RuntimeError("SQS_SCORE_QUEUE_URL is not set")
    sqs = get_sqs()
    sqs.send_message(
        QueueUrl=settings.sqs_score_queue_url,
        MessageBody=json.dumps({"interview_id": interview_id}),
    )


def create_interview_row(application_id: str | None, token: str) -> str:
    token_h = hash_token(token)
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO interviews (application_id, token_hash, status)
                VALUES (%s, %s, 'pending')
                RETURNING id
                """,
                (application_id, token_h),
            )
            row = cur.fetchone()
            conn.commit()
            return str(row["id"])


def mark_interview_started(interview_id: str) -> None:
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                UPDATE interviews
                SET status = 'in_progress', started_at = COALESCE(started_at, NOW())
                WHERE id = %s
                """,
                (interview_id,),
            )
            conn.commit()


def mark_interview_completed(interview_id: str) -> None:
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                UPDATE interviews
                SET status = 'awaiting_score', completed_at = NOW()
                WHERE id = %s
                """,
                (interview_id,),
            )
            cur.execute(
                """
                UPDATE applications a
                SET status = 'interview_completed', updated_at = NOW()
                FROM interviews i
                WHERE i.id = %s AND i.application_id = a.id
                """,
                (interview_id,),
            )
            conn.commit()


def fetch_application(application_id: str) -> dict[str, Any] | None:
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT a.*, p.name, p.email, r.resume_text, j.job_description, j.notes
                FROM applications a
                JOIN people p ON p.id = a.person_id
                JOIN resumes r ON r.id = a.resume_id
                JOIN jobs j ON j.id = a.job_id
                WHERE a.id = %s
                """,
                (application_id,),
            )
            return cur.fetchone()
