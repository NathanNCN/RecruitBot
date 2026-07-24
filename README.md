# RecruitBot

Voice-first screening: **resume + job description → personalized questions → spoken answers → transcript → LLM-as-Judge rank**.

## Stack

| Piece | Tech |
|-------|------|
| Recruiter + candidate UI | Next.js (TypeScript) in `web/` |
| Live interview API | FastAPI (Python) in `interview/` |
| Async workers | Go in `worker/` (resume ingest + scoring) |
| Durable data | Postgres |
| Session / tokens / rate limits | Redis |
| Files + queues | S3 + SQS (LocalStack locally) |

## Quick start (local)

```bash
cp .env.example .env
docker compose up -d postgres redis localstack
# wait ~10s for LocalStack init

# Terminal A — interview API
cd interview && pip install -r requirements.txt
REDIS_URL=redis://localhost:6380/0 MOCK_LLM=true uvicorn app.main:app --reload --port 8000

# Terminal B — Go worker
cd worker && go mod tidy && \
  REDIS_URL=redis://localhost:6380/0 MOCK_LLM=true go run -buildvcs=false .

# Terminal C — web
cd web && npm install && npm run dev
```

Open [http://localhost:3000](http://localhost:3000) → **Dashboard** → **Start Stage-1 fixture interview**.

Note: Redis is published on host port **6380** (to avoid clashes with a local Redis on 6379).
Recruiter API key default: `dev-recruiter-key` (header `X-Recruiter-Key`).

## Full stack via Docker

```bash
cp .env.example .env
docker compose up --build
```

- Web: http://localhost:3000  
- Interview API: http://localhost:8000/health  

For real AWS (no LocalStack), use [`.env.production.example`](.env.production.example): unset `AWS_ENDPOINT_URL`, point at managed Postgres/Redis/S3/SQS, set `OPENAI_API_KEY` and `MOCK_LLM=false`. Run the three app containers with Compose on a VM, Fly, or Railway — no Kubernetes.

Demo recording outline: [`DEMO.md`](DEMO.md).

## Stages

1. **Interview loop** — fixture resume/JD, streaming questions, push-to-talk → Whisper/mock STT, Redis resume-on-refresh  
2. **Scoring** — SQS score queue → LLM-as-Judge → `interview_results` + `/dashboard/results`  
3. **Ingestion** — presigned S3 upload → SQS → Go worker (PDF, hash idempotency, retries, DLQ) → fit score  
4. **Dashboard + invites** — batch JD, ranked list, multi-invite, Resend or console link  
5. **Deploy** — Docker Compose (no Kubernetes); see `DEMO.md`  

## Environment

See [`.env.example`](.env.example). Set `OPENAI_API_KEY` and `MOCK_LLM=false` for real LLM + Whisper. Set `RESEND_API_KEY` for invite email.

## Philosophy

Nothing a human is waiting on blocks on a slow AI call. Slow work goes on SQS; temporary state lives in Redis; permanent results live in Postgres.
