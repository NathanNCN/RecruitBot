# Real infra runbook (Phase 1)

Wire RecruitBot to **AWS S3 + SQS** and **Supabase Postgres**. Keep `MOCK_LLM=true` until you have an OpenAI key.

## Prerequisites

- AWS account + IAM user/keys with S3 and SQS permissions
- Supabase project
- Local Redis (`docker compose up -d redis`) on port **6380**
- AWS CLI (`brew install awscli`) then `aws configure`

## 1. Supabase

1. Create a project at [supabase.com](https://supabase.com)
2. **Project Settings → Database → Connection string → URI** (Session mode pooler)
3. Append `?sslmode=require` if missing
4. Apply schema:

```bash
export DATABASE_URL='postgresql://postgres.xxx:PASSWORD@aws-0-....pooler.supabase.com:5432/postgres?sslmode=require'
./infra/apply-supabase-schema.sh
```

Or paste [`db/init.sql`](db/init.sql) into the Supabase SQL Editor.

If you previously used `batches`/`candidates`, run the destructive [`db/migrate_to_applications.sql`](db/migrate_to_applications.sql) instead (wipes those tables).

5. Put the same `DATABASE_URL` in `.env` for web / interview / worker.

## 2. AWS S3 + SQS

```bash
aws configure   # or export AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY
./infra/setup-aws.sh
```

The script creates:

- Private bucket `recruitbot-resumes` with CORS for `http://localhost:3000`
- Queues `recruitbot-resume` / `recruitbot-score` with DLQs (`maxReceiveCount=3`)

Copy the printed `S3_BUCKET` and queue URLs into `.env`.

**Critical:** leave `AWS_ENDPOINT_URL` empty/unset so SDKs hit real AWS (not LocalStack).

## 3. Run apps against real infra

```bash
# Redis only from compose (no LocalStack / docker Postgres needed)
docker compose up -d redis

# Load .env in each terminal (or export vars)
cd interview && uvicorn app.main:app --reload --port 8000
cd worker && go run -buildvcs=false .
cd web && npm run dev
```

## 4. Prove with real PDFs

Sample resumes live in [`fixtures/resumes/`](fixtures/resumes/):

```bash
./scripts/e2e-upload-resumes.sh
```

Or manually: Dashboard → create batch → drop the three PDFs → watch status → `scored`.

Idempotency check: upload `alex_rivera.pdf` twice in the same batch; the duplicate should fail or skip via `content_hash`.

## 5. LocalStack fallback (offline)

```bash
docker compose up -d postgres redis localstack
# set AWS_ENDPOINT_URL=http://localhost:4566 and LocalStack queue URLs in .env
# DATABASE_URL=postgresql://recruitbot:recruitbot@localhost:5432/recruitbot
```

## Phase 2 (after OpenAI key)

See [`evals/PHASE2.md`](evals/PHASE2.md): flip `MOCK_LLM=false`, improve question gen + Whisper, then judge rubrics.
