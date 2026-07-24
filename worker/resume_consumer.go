package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"log"
	"time"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/service/sqs"
	"github.com/jackc/pgx/v5"
)

type resumeMsg struct {
	CandidateID string `json:"candidate_id"`
	BatchID     string `json:"batch_id"`
	S3Key       string `json:"s3_key"`
}

func runResumeConsumer(ctx context.Context, cfg Config, awsClients *AWSClients, db *DB, concurrency int) error {
	sem := make(chan struct{}, concurrency)
	for {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		out, err := awsClients.SQS.ReceiveMessage(ctx, &sqs.ReceiveMessageInput{
			QueueUrl:            aws.String(cfg.ResumeQueueURL),
			MaxNumberOfMessages: 5,
			WaitTimeSeconds:     10,
			VisibilityTimeout:   60,
		})
		if err != nil {
			if ctx.Err() != nil {
				return ctx.Err()
			}
			log.Printf("resume receive: %v", err)
			time.Sleep(2 * time.Second)
			continue
		}
		for _, msg := range out.Messages {
			sem <- struct{}{}
			m := msg
			go func() {
				defer func() { <-sem }()
				if err := processResumeWithRetry(ctx, cfg, awsClients, db, aws.ToString(m.Body)); err != nil {
					log.Printf("resume job failed: %v", err)
					return
				}
				_, _ = awsClients.SQS.DeleteMessage(ctx, &sqs.DeleteMessageInput{
					QueueUrl:      aws.String(cfg.ResumeQueueURL),
					ReceiptHandle: m.ReceiptHandle,
				})
			}()
		}
	}
}

func processResumeWithRetry(ctx context.Context, cfg Config, awsClients *AWSClients, db *DB, body string) error {
	var last error
	for attempt := 0; attempt < 3; attempt++ {
		if attempt > 0 {
			time.Sleep(time.Duration(1<<attempt) * time.Second)
		}
		last = processResume(ctx, cfg, awsClients, db, body)
		if last == nil {
			return nil
		}
		log.Printf("resume attempt %d: %v", attempt+1, last)
	}
	return last
}

func processResume(ctx context.Context, cfg Config, awsClients *AWSClients, db *DB, body string) error {
	var msg resumeMsg
	if err := json.Unmarshal([]byte(body), &msg); err != nil {
		return err
	}
	data, err := DownloadS3(ctx, awsClients.S3, cfg.S3Bucket, msg.S3Key)
	if err != nil {
		_ = db.MarkCandidateFailed(ctx, msg.CandidateID, "s3 download failed: "+err.Error())
		return err
	}
	hashBytes := sha256.Sum256(data)
	hash := hex.EncodeToString(hashBytes[:])

	existing, err := db.FindByHash(ctx, msg.BatchID, hash)
	if err == nil && existing != "" && existing != msg.CandidateID {
		_ = db.MarkCandidateFailed(ctx, msg.CandidateID, "duplicate content hash of "+existing)
		return nil
	}
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return err
	}

	text, err := ExtractPDFText(data)
	if err != nil {
		_ = db.MarkCandidateFailed(ctx, msg.CandidateID, "pdf extract failed: "+err.Error())
		return err
	}
	jd, _, err := db.GetBatch(ctx, msg.BatchID)
	if err != nil {
		return err
	}
	fit, err := StructureAndScore(ctx, cfg, text, jd)
	if err != nil {
		_ = db.MarkCandidateFailed(ctx, msg.CandidateID, "llm failed: "+err.Error())
		return err
	}
	return db.UpdateCandidateProcessed(ctx, msg.CandidateID, hash, text, fit.Profile, fit.Score, fit.Rationale, fit.Profile.Name, fit.Profile.Email)
}
