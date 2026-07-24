# RecruitBot demo script (Stage 5)

Target length: **2–3 minutes**.

## Setup before recording

1. `docker compose up --build`
2. Confirm http://localhost:3000 and http://localhost:8000/health
3. Optional: set `OPENAI_API_KEY` and `MOCK_LLM=false` for live LLM/Whisper

## Script

1. **Hook (15s)** — Home page. “Candidates spam AI-tuned resumes. RecruitBot makes screening personal again: every interview is generated from that person’s resume and answered by voice.”
2. **Upload (30s)** — Dashboard → paste a job description → create batch → drop 2–3 PDFs. Show statuses flip from `queued` → `scored` without the UI blocking.
3. **Invite (20s)** — Select top candidates → Invite. Show console/email link (or Resend inbox).
4. **Voice interview (60s)** — Open candidate link. Show streaming question. Answer with push-to-talk (or text fallback). Refresh mid-interview to prove Redis resume.
5. **Judge (30s)** — Finish interview → Results page shows overall score + summary from the separate judge worker.
6. **Close (15s)** — Architecture one-liner: “Queues for slow work, Redis for sessions, Postgres for truth — Next.js, FastAPI, Go.”

## Production swap (no Kubernetes)

- Point `AWS_ENDPOINT_URL` empty / omit; use real IAM credentials
- Real S3 bucket + SQS queues (with DLQs) matching env names
- Managed Postgres + Redis
- Run `web`, `interview`, and `worker` as three containers on Fly.io, Railway, or a single VM with Compose

## Checklist

- [ ] Fixture path works without uploads
- [ ] Upload → ranked list
- [ ] Invite → voice interview → scored result
- [ ] Duplicate resume hash does not create a second scored profile
- [ ] Rate limit returns 429 under abuse
