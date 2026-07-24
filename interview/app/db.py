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
    return boto3.client(
        "sqs",
        endpoint_url=settings.aws_endpoint_url or None,
        aws_access_key_id=settings.aws_access_key_id,
        aws_secret_access_key=settings.aws_secret_access_key,
        region_name=settings.aws_region,
    )


def enqueue_score_job(interview_id: str) -> None:
    sqs = get_sqs()
    sqs.send_message(
        QueueUrl=settings.sqs_score_queue_url,
        MessageBody=json.dumps({"interview_id": interview_id}),
    )


def create_interview_row(candidate_id: str | None, token: str) -> str:
    token_h = hash_token(token)
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO interviews (candidate_id, token_hash, status)
                VALUES (%s, %s, 'pending')
                RETURNING id
                """,
                (candidate_id, token_h),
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
                UPDATE candidates c
                SET status = 'interview_completed', updated_at = NOW()
                FROM interviews i
                WHERE i.id = %s AND i.candidate_id = c.id
                """,
                (interview_id,),
            )
            conn.commit()


def fetch_candidate(candidate_id: str) -> dict[str, Any] | None:
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT * FROM candidates WHERE id = %s", (candidate_id,))
            return cur.fetchone()


def fetch_batch(batch_id: str) -> dict[str, Any] | None:
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT * FROM batches WHERE id = %s", (batch_id,))
            return cur.fetchone()
