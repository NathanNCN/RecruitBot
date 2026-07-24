#!/usr/bin/env bash
# Upload fixture PDFs through the dashboard API and wait for scored status.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
API="${APP_BASE_URL:-http://localhost:3000}"
KEY="${RECRUITER_API_KEY:-dev-recruiter-key}"
DIR="${ROOT}/fixtures/resumes"

echo "==> Creating job"
JOB=$(curl -sf -X POST "${API}/api/jobs" \
  -H "Content-Type: application/json" \
  -H "X-Recruiter-Key: ${KEY}" \
  -d '{"job_description":"Backend engineer for AI screening. Need SQS workers, Postgres, Redis, clear communication.","notes":"e2e fixture upload","title":"Backend Engineer","company_name":"Demo Company"}' \
  | python3 -c 'import sys,json; print(json.load(sys.stdin)["id"])')
echo "job=${JOB}"

upload_one() {
  local file="$1"
  local base name
  base="$(basename "$file")"
  name="${base%.pdf}"
  echo "==> Presign ${name}"
  PRESIGN=$(curl -sf -X POST "${API}/api/uploads/presign" \
    -H "Content-Type: application/json" \
    -H "X-Recruiter-Key: ${KEY}" \
    -d "{\"job_id\":\"${JOB}\",\"filename\":\"${base}\",\"content_type\":\"application/pdf\",\"name\":\"${name}\",\"email\":\"${name}@example.com\"}")
  URL=$(echo "$PRESIGN" | python3 -c 'import sys,json; print(json.load(sys.stdin)["upload_url"])')
  AID=$(echo "$PRESIGN" | python3 -c 'import sys,json; print(json.load(sys.stdin)["application_id"])')
  CODE=$(curl -s -o /tmp/put.body -w "%{http_code}" -X PUT "$URL" \
    -H "Content-Type: application/pdf" --data-binary @"$file")
  echo "PUT ${name} -> ${CODE}"
  if [ "$CODE" != "200" ]; then
    cat /tmp/put.body; exit 1
  fi
  curl -sf -X POST "${API}/api/uploads/complete" \
    -H "Content-Type: application/json" \
    -H "X-Recruiter-Key: ${KEY}" \
    -d "{\"application_id\":\"${AID}\",\"job_id\":\"${JOB}\"}" >/dev/null
  echo "queued ${AID}"
}

shopt -s nullglob
FILES=("$DIR"/*.pdf)
if [ ${#FILES[@]} -eq 0 ]; then
  echo "No PDFs in ${DIR}"; exit 1
fi
for f in "${FILES[@]}"; do
  upload_one "$f"
done

echo "==> Waiting for scored applications (up to 90s)"
for i in $(seq 1 30); do
  RESP=$(curl -sf "${API}/api/jobs/${JOB}/applications" -H "X-Recruiter-Key: ${KEY}")
  COUNTS=$(echo "$RESP" | python3 -c '
import json, sys
rows = json.load(sys.stdin).get("applications") or []
print("n=%d" % len(rows), file=sys.stderr)
for c in rows:
    print("  %s: status=%s fit=%s" % (c.get("name"), c.get("status"), c.get("fit_score")), file=sys.stderr)
scored = sum(1 for c in rows if c.get("status") == "scored")
failed = sum(1 for c in rows if c.get("status") == "failed")
print("%d %d %d" % (scored, failed, len(rows)))
')
  read -r SCORED FAILED TOTAL <<<"$COUNTS"
  if [ "${SCORED:-0}" -ge 3 ]; then
    echo "PASS: ${SCORED}/${TOTAL} scored"
    exit 0
  fi
  if [ "${FAILED:-0}" -gt 0 ] && [ "$((SCORED + FAILED))" -ge 3 ]; then
    echo "FAIL: some applications failed"
    exit 1
  fi
  sleep 3
done

echo "TIMEOUT waiting for scores (scored=${SCORED:-0} failed=${FAILED:-0} total=${TOTAL:-0})"
exit 1
