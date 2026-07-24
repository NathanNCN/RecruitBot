#!/usr/bin/env bash
# Provision real AWS S3 + SQS (+ DLQs) for RecruitBot.
# Prerequisites: aws CLI configured (aws configure) or env credentials.
set -euo pipefail

REGION="us-east-2"
BUCKET="${S3_BUCKET:-recruitbot-resumes-use2}"
RESUME_Q="${RESUME_QUEUE_NAME:-recruitbot-resume}"
SCORE_Q="${SCORE_QUEUE_NAME:-recruitbot-score}"
RESUME_DLQ="${RESUME_DLQ_NAME:-recruitbot-resume-dlq}"
SCORE_DLQ="${SCORE_DLQ_NAME:-recruitbot-score-dlq}"
CORS_ORIGIN="${CORS_ORIGIN:-http://localhost:3000}"

echo "==> Using region=$REGION bucket=$BUCKET"

ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
echo "==> Account $ACCOUNT"

# S3 bucket names are global. Refuse to reuse a bucket that lives in another region.
bucket_region() {
  local loc
  loc=$(aws s3api get-bucket-location --bucket "$1" --query LocationConstraint --output text 2>/dev/null || true)
  if [ -z "$loc" ] || [ "$loc" = "None" ] || [ "$loc" = "null" ]; then
    echo "us-east-1"
  else
    echo "$loc"
  fi
}

if aws s3api head-bucket --bucket "$BUCKET" 2>/dev/null; then
  EXISTING_REGION=$(bucket_region "$BUCKET")
  if [ "$EXISTING_REGION" != "$REGION" ]; then
    echo "ERROR: bucket $BUCKET exists in $EXISTING_REGION, but this script targets $REGION." >&2
    echo "Delete it (must be empty) or set S3_BUCKET to a new name, then re-run." >&2
    echo "  aws s3api delete-bucket --bucket $BUCKET --region $EXISTING_REGION" >&2
    exit 1
  fi
  echo "Bucket exists: $BUCKET ($REGION)"
else
  if [ "$REGION" = "us-east-1" ]; then
    aws s3api create-bucket --bucket "$BUCKET" --region "$REGION"
  else
    aws s3api create-bucket --bucket "$BUCKET" --region "$REGION" \
      --create-bucket-configuration LocationConstraint="$REGION"
  fi
  echo "Created bucket: $BUCKET ($REGION)"
fi

# Block public access
aws s3api put-public-access-block --bucket "$BUCKET" --region "$REGION" --public-access-block-configuration \
  "BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true"

# CORS for browser presigned PUTs
TMP_CORS=$(mktemp)
cat >"$TMP_CORS" <<EOF
{
  "CORSRules": [
    {
      "AllowedHeaders": ["*"],
      "AllowedMethods": ["GET", "PUT", "HEAD"],
      "AllowedOrigins": ["${CORS_ORIGIN}"],
      "ExposeHeaders": ["ETag"],
      "MaxAgeSeconds": 3000
    }
  ]
}
EOF
aws s3api put-bucket-cors --bucket "$BUCKET" --region "$REGION" --cors-configuration "file://${TMP_CORS}"
rm -f "$TMP_CORS"
echo "CORS set for $CORS_ORIGIN"

create_q() {
  local name="$1"
  local url
  if url=$(aws sqs create-queue --queue-name "$name" --region "$REGION" --query QueueUrl --output text 2>/dev/null); then
    echo "$url"
  else
    aws sqs get-queue-url --queue-name "$name" --region "$REGION" --query QueueUrl --output text
  fi
}

RESUME_DLQ_URL=$(create_q "$RESUME_DLQ")
SCORE_DLQ_URL=$(create_q "$SCORE_DLQ")
RESUME_URL=$(create_q "$RESUME_Q")
SCORE_URL=$(create_q "$SCORE_Q")

RESUME_DLQ_ARN=$(aws sqs get-queue-attributes --queue-url "$RESUME_DLQ_URL" --region "$REGION" --attribute-names QueueArn --query 'Attributes.QueueArn' --output text)
SCORE_DLQ_ARN=$(aws sqs get-queue-attributes --queue-url "$SCORE_DLQ_URL" --region "$REGION" --attribute-names QueueArn --query 'Attributes.QueueArn' --output text)

aws sqs set-queue-attributes --queue-url "$RESUME_URL" --region "$REGION" --attributes \
  "{\"RedrivePolicy\":\"{\\\"deadLetterTargetArn\\\":\\\"${RESUME_DLQ_ARN}\\\",\\\"maxReceiveCount\\\":\\\"3\\\"}\"}"
aws sqs set-queue-attributes --queue-url "$SCORE_URL" --region "$REGION" --attributes \
  "{\"RedrivePolicy\":\"{\\\"deadLetterTargetArn\\\":\\\"${SCORE_DLQ_ARN}\\\",\\\"maxReceiveCount\\\":\\\"3\\\"}\"}"

echo
echo "==> Done. Add these to .env (and leave AWS_ENDPOINT_URL empty/unset):"
echo
echo "AWS_REGION=${REGION}"
echo "S3_BUCKET=${BUCKET}"
echo "SQS_RESUME_QUEUE_URL=${RESUME_URL}"
echo "SQS_SCORE_QUEUE_URL=${SCORE_URL}"
echo "# AWS_ENDPOINT_URL="
echo "MOCK_LLM=true"
echo
echo "Also set AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY (or use aws configure)."
