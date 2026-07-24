from __future__ import annotations

from pathlib import Path
from typing import Any

from fastapi import FastAPI, File, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from sse_starlette.sse import EventSourceResponse

from app import db, llm
from app.config import settings
from app.redis_client import (
    check_rate_limit,
    close_redis,
    get_redis,
    invite_key,
    load_json,
    save_json,
    session_key,
)

FIXTURES = Path(__file__).resolve().parent.parent / "fixtures"

app = FastAPI(title="RecruitBot Interview API", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in settings.cors_origins.split(",") if o.strip()],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class CreateFixtureSessionRequest(BaseModel):
    candidate_name: str = "Alex Rivera"
    candidate_email: str = "alex.rivera@example.com"


class CreateInviteRequest(BaseModel):
    application_id: str | None = None
    candidate_id: str | None = None  # back-compat alias for application_id
    resume_text: str
    job_description: str
    notes: str = ""
    candidate_name: str = ""
    candidate_email: str = ""


class TextAnswerRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=8000)


def _require_recruiter(x_recruiter_key: str | None) -> None:
    if not x_recruiter_key or x_recruiter_key != settings.recruiter_api_key:
        raise HTTPException(status_code=401, detail="Invalid recruiter key")


async def _rate_limit(token: str, bucket: str) -> None:
    ok = await check_rate_limit(token, bucket, settings.rate_limit_per_minute)
    if not ok:
        raise HTTPException(status_code=429, detail="Rate limit exceeded")


async def _resolve_session(token: str) -> dict[str, Any]:
    invite = await load_json(invite_key(token))
    if not invite:
        raise HTTPException(status_code=404, detail="Invalid or expired interview link")
    session = await load_json(session_key(invite["interview_id"]))
    if not session:
        raise HTTPException(status_code=404, detail="Interview session not found")
    return session


async def _persist_session(session: dict[str, Any]) -> None:
    await save_json(session_key(session["interview_id"]), session, ttl=settings.invite_ttl_seconds)


def _public_session(session: dict[str, Any]) -> dict[str, Any]:
    return {
        "interview_id": session["interview_id"],
        "candidate_name": session.get("candidate_name", ""),
        "status": session["status"],
        "current_index": session["current_index"],
        "total_questions": len(session["questions"]),
        "awaiting_follow_up": session.get("awaiting_follow_up", False),
        "current_question": _current_prompt(session),
        "transcript": session.get("transcript", []),
    }


def _current_prompt(session: dict[str, Any]) -> str | None:
    if session["status"] in ("completed", "awaiting_score"):
        return None
    if session.get("awaiting_follow_up") and session.get("pending_follow_up"):
        return session["pending_follow_up"]
    idx = session["current_index"]
    questions = session["questions"]
    if idx >= len(questions):
        return None
    return questions[idx]["text"]


async def _build_session(
    *,
    resume_text: str,
    job_description: str,
    notes: str = "",
    application_id: str | None = None,
    candidate_name: str = "",
    candidate_email: str = "",
) -> dict[str, Any]:
    token = db.mint_token()
    try:
        interview_id = db.create_interview_row(application_id, token)
    except Exception:
        # Postgres may be unavailable in pure Stage-1 local runs; fall back to Redis-only id.
        interview_id = db.mint_interview_id()

    questions = await llm.generate_questions(resume_text, job_description, notes)
    session = {
        "interview_id": interview_id,
        "token": token,
        "application_id": application_id,
        "candidate_id": application_id,  # back-compat for older score payloads
        "candidate_name": candidate_name,
        "candidate_email": candidate_email,
        "resume_text": resume_text,
        "job_description": job_description,
        "notes": notes,
        "questions": questions,
        "current_index": 0,
        "awaiting_follow_up": False,
        "pending_follow_up": None,
        "active_question_text": questions[0]["text"] if questions else None,
        "status": "ready",
        "transcript": [],
    }
    await save_json(invite_key(token), {"interview_id": interview_id}, ttl=settings.invite_ttl_seconds)
    await _persist_session(session)
    return session


@app.on_event("shutdown")
async def shutdown() -> None:
    await close_redis()


@app.get("/health")
async def health() -> dict[str, str]:
    r = await get_redis()
    await r.ping()
    return {"status": "ok", "mock_llm": str(settings.use_mock).lower()}


@app.post("/v1/sessions/fixture")
async def create_fixture_session(
    body: CreateFixtureSessionRequest,
    x_recruiter_key: str | None = Header(default=None),
) -> dict[str, Any]:
    _require_recruiter(x_recruiter_key)
    resume = (FIXTURES / "resume.txt").read_text()
    jd = (FIXTURES / "job_description.txt").read_text()
    session = await _build_session(
        resume_text=resume,
        job_description=jd,
        candidate_name=body.candidate_name,
        candidate_email=body.candidate_email,
    )
    return {
        "token": session["token"],
        "interview_id": session["interview_id"],
        "interview_url_path": f"/interview/{session['token']}",
        "session": _public_session(session),
    }


@app.post("/v1/invites")
async def create_invite(
    body: CreateInviteRequest,
    x_recruiter_key: str | None = Header(default=None),
) -> dict[str, Any]:
    _require_recruiter(x_recruiter_key)
    application_id = body.application_id or body.candidate_id
    session = await _build_session(
        resume_text=body.resume_text,
        job_description=body.job_description,
        notes=body.notes,
        application_id=application_id,
        candidate_name=body.candidate_name,
        candidate_email=body.candidate_email,
    )
    return {
        "token": session["token"],
        "interview_id": session["interview_id"],
        "interview_url_path": f"/interview/{session['token']}",
    }


@app.get("/v1/interviews/{token}")
async def get_interview(token: str) -> dict[str, Any]:
    await _rate_limit(token, "get")
    session = await _resolve_session(token)
    return _public_session(session)


@app.get("/v1/interviews/{token}/stream")
async def stream_question(token: str) -> EventSourceResponse:
    await _rate_limit(token, "stream")
    session = await _resolve_session(token)

    if session["status"] in ("completed", "awaiting_score"):
        async def done():
            yield {"event": "done", "data": "interview_complete"}

        return EventSourceResponse(done())

    prompt = _current_prompt(session)
    if not prompt:
        async def empty():
            yield {"event": "done", "data": "no_question"}

        return EventSourceResponse(empty())

    if session["status"] == "ready":
        session["status"] = "in_progress"
        try:
            db.mark_interview_started(session["interview_id"])
        except Exception:
            pass
        await _persist_session(session)

    async def event_gen():
        full = ""
        async for chunk in llm.stream_question_text(prompt):
            full += chunk
            yield {"event": "token", "data": chunk}
        # Record interviewer turn if not already last assistant message
        transcript = session.get("transcript", [])
        if not transcript or transcript[-1].get("role") != "assistant" or transcript[-1].get("text") != full:
            transcript.append(
                {
                    "role": "assistant",
                    "text": full,
                    "question_index": session["current_index"],
                    "is_follow_up": bool(session.get("awaiting_follow_up")),
                }
            )
            session["transcript"] = transcript
            session["active_question_text"] = prompt
            await _persist_session(session)
        yield {"event": "done", "data": full}

    return EventSourceResponse(event_gen())


async def _apply_answer(session: dict[str, Any], answer_text: str) -> dict[str, Any]:
    answer = llm.sanitize_candidate_text(answer_text)
    if not answer:
        raise HTTPException(status_code=400, detail="Empty transcription")

    question_text = session.get("active_question_text") or _current_prompt(session) or ""
    session.setdefault("transcript", []).append(
        {
            "role": "candidate",
            "text": answer,
            "question_index": session["current_index"],
            "is_follow_up": bool(session.get("awaiting_follow_up")),
        }
    )

    if session.get("awaiting_follow_up"):
        session["awaiting_follow_up"] = False
        session["pending_follow_up"] = None
        session["current_index"] += 1
    else:
        follow = await llm.maybe_follow_up(question_text, answer)
        if follow:
            session["awaiting_follow_up"] = True
            session["pending_follow_up"] = follow
        else:
            session["current_index"] += 1

    if session["current_index"] >= len(session["questions"]) and not session.get("awaiting_follow_up"):
        session["status"] = "awaiting_score"
        try:
            db.mark_interview_completed(session["interview_id"])
            db.enqueue_score_job(session["interview_id"])
        except Exception:
            # Score queue may be down during early Stage 1; session still completes in Redis.
            session["status"] = "completed"
        # Keep a durable copy of transcript on the session for the judge worker
        await _persist_session(session)
        # Also stash under a dedicated key the worker can read
        await save_json(
            f"score_payload:{session['interview_id']}",
            {
                "interview_id": session["interview_id"],
                "application_id": session.get("application_id"),
                "candidate_id": session.get("application_id"),
                "transcript": session["transcript"],
                "questions": session["questions"],
                "job_description": session.get("job_description", ""),
                "resume_text": session.get("resume_text", ""),
            },
            ttl=settings.invite_ttl_seconds,
        )
    else:
        await _persist_session(session)

    return _public_session(session)


@app.post("/v1/interviews/{token}/answer")
async def submit_audio_answer(token: str, audio: UploadFile = File(...)) -> dict[str, Any]:
    await _rate_limit(token, "answer")
    session = await _resolve_session(token)
    if session["status"] in ("completed", "awaiting_score"):
        raise HTTPException(status_code=400, detail="Interview already completed")

    data = await audio.read()
    if len(data) > 25 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Audio too large")
    if len(data) < 10:
        raise HTTPException(status_code=400, detail="Audio too small")

    text = await llm.transcribe_audio(data, filename=audio.filename or "answer.webm")
    result = await _apply_answer(session, text)
    result["transcription"] = text
    return result


@app.post("/v1/interviews/{token}/answer-text")
async def submit_text_answer(token: str, body: TextAnswerRequest) -> dict[str, Any]:
    """Dev/fallback path when mic is unavailable; still sanitized like voice transcripts."""
    await _rate_limit(token, "answer")
    session = await _resolve_session(token)
    if session["status"] in ("completed", "awaiting_score"):
        raise HTTPException(status_code=400, detail="Interview already completed")
    return await _apply_answer(session, body.text)
