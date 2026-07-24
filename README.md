# RecruitBot

Voice-first screening: **resume + job description → personalized questions → spoken answers → transcript → LLM-as-Judge rank**.

## Stack

| Piece | Tech |
|-------|------|
| Recruiter + candidate UI | Next.js (TypeScript) in `web/` |
| Live interview API | FastAPI (Python) in `interview/` |
| Async workers | Go in `worker/` (resume ingest + scoring) |
| Durable data | Postgres (Docker local **or Supabase**) |
| Session / tokens / rate limits | Redis |
| Files + queues | S3 + SQS (**LocalStack** local **or real AWS**) |

## Quick start (LocalStack)

```bash
# Edit .env: LocalStack endpoint, local DATABASE_URL, LocalStack queue URLs
docker compose up -d postgres redis localstack

cd interview && pip install -r requirements.txt && uvicorn app.main:app --reload --port 8000
cd worker && go run -buildvcs=false .
cd web && npm install && npm run dev
```

Open http://localhost:3000 → **Dashboard**. Redis is on host port **6380**.

## Real AWS + Supabase (Phase 1)

Follow **[REAL_INFRA.md](REAL_INFRA.md)**:

1. Supabase + `./infra/apply-supabase-schema.sh`
2. `./infra/setup-aws.sh` (S3 CORS + SQS/DLQs) — paste printed vars into `.env`
3. Leave `AWS_ENDPOINT_URL` empty/unset
4. Upload fixtures: `./scripts/e2e-upload-resumes.sh`

Sample PDFs: [`fixtures/resumes/`](fixtures/resumes/)

Keep `MOCK_LLM=true` until you have an OpenAI key. Then see [`evals/PHASE2.md`](evals/PHASE2.md).

## Full stack via Docker

```bash
docker compose up --build
```

## Data model

- `companies` — employers  
- `people` — applicants  
- `resumes` — documents owned by a person  
- `jobs` — open roles (JD lives here)  
- `applications` — person + resume + job (fit score / status)  
- `interviews` / `interview_results` — voice screen linked to an application  

Fresh install: [`db/init.sql`](db/init.sql). From old batches/candidates: [`db/migrate_to_applications.sql`](db/migrate_to_applications.sql) (destructive).

Config lives in **`.env`** only (gitignored). Real AWS steps: [`REAL_INFRA.md`](REAL_INFRA.md).

## Philosophy

Nothing a human is waiting on blocks on a slow AI call. Slow work goes on SQS; temporary state lives in Redis; permanent results live in Postgres.
