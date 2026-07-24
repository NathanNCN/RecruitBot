#!/bin/bash
set -euo pipefail

echo "Initializing LocalStack S3 + SQS..."

awslocal s3 mb s3://recruitbot-resumes || true

awslocal sqs create-queue --queue-name recruitbot-resume-dlq || true
awslocal sqs create-queue --queue-name recruitbot-score-dlq || true
awslocal sqs create-queue --queue-name recruitbot-resume || true
awslocal sqs create-queue --queue-name recruitbot-score || true

RESUME_DLQ_ARN=$(awslocal sqs get-queue-attributes \
  --queue-url http://sqs.us-east-1.localhost.localstack.cloud:4566/000000000000/recruitbot-resume-dlq \
  --attribute-names QueueArn \
  --query 'Attributes.QueueArn' \
  --output text)

SCORE_DLQ_ARN=$(awslocal sqs get-queue-attributes \
  --queue-url http://sqs.us-east-1.localhost.localstack.cloud:4566/000000000000/recruitbot-score-dlq \
  --attribute-names QueueArn \
  --query 'Attributes.QueueArn' \
  --output text)

awslocal sqs set-queue-attributes \
  --queue-url http://sqs.us-east-1.localhost.localstack.cloud:4566/000000000000/recruitbot-resume \
  --attributes "{\"RedrivePolicy\":\"{\\\"deadLetterTargetArn\\\":\\\"${RESUME_DLQ_ARN}\\\",\\\"maxReceiveCount\\\":\\\"3\\\"}\"}"

awslocal sqs set-queue-attributes \
  --queue-url http://sqs.us-east-1.localhost.localstack.cloud:4566/000000000000/recruitbot-score \
  --attributes "{\"RedrivePolicy\":\"{\\\"deadLetterTargetArn\\\":\\\"${SCORE_DLQ_ARN}\\\",\\\"maxReceiveCount\\\":\\\"3\\\"}\"}"

echo "LocalStack init complete."
