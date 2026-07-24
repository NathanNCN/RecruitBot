# Phase 2 — AI quality (after OpenAI key)

Do **not** start until Phase 1 (real S3 + Supabase + PDF upload) is green and you have `OPENAI_API_KEY`.

## Flip the switch

```bash
# in .env
OPENAI_API_KEY=sk-...
MOCK_LLM=false
```

Restart interview API + worker.

## 2a. Parse → structure → questions

Code:

- Worker structure/fit: [`worker/llm.go`](../worker/llm.go) `StructureAndScore`
- Question gen + follow-ups + Whisper: [`interview/app/llm.py`](../interview/app/llm.py)

Checklist (manual, use golden resumes below):

| Resume | Expect questions about |
|--------|-------------------------|
| `fixtures/resumes/alex_rivera.pdf` | SQS idempotency / content hashing, DLQ, Redis vs Postgres |
| `fixtures/resumes/jordan_lee.pdf` | Presigned uploads, Next.js ranking UX (not fake Go depth) |
| `fixtures/resumes/sam_patel.pdf` | Queue concurrency, backoff, observability |

Pass criteria:

- ≥5 questions total, ≥1 behavioral
- Each resume-specific question cites a **real claim** from that PDF
- No invented employers/skills

Voice: use push-to-talk on `/interview/[token]`; confirm Whisper transcript appears (not mock paragraph).

## 2b. LLM-as-Judge

Code: [`worker/llm.go`](../worker/llm.go) `JudgeInterview`

Pass criteria:

- Per-answer grades for relevance / depth / specificity / communication
- One-sentence justification each
- Overall score + short summary in `/dashboard/results`
- Re-run same transcript twice → scores within ~1.0 of each other

## Golden transcript fixture (optional)

After one live interview, save Redis `score_payload:{id}` JSON under `evals/transcripts/` for offline judge iteration.
