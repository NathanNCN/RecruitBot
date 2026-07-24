package main

import (
	"context"
	"encoding/json"
	"log"
	"time"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/service/sqs"
	"github.com/redis/go-redis/v9"
)

type scoreMsg struct {
	InterviewID string `json:"interview_id"`
}

type scorePayload struct {
	InterviewID    string `json:"interview_id"`
	CandidateID    any    `json:"candidate_id"`
	Transcript     any    `json:"transcript"`
	Questions      any    `json:"questions"`
	JobDescription string `json:"job_description"`
	ResumeText     string `json:"resume_text"`
}

func runScoreConsumer(ctx context.Context, cfg Config, awsClients *AWSClients, db *DB, rdb *redis.Client, concurrency int) error {
	sem := make(chan struct{}, concurrency)
	for {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		out, err := awsClients.SQS.ReceiveMessage(ctx, &sqs.ReceiveMessageInput{
			QueueUrl:            aws.String(cfg.ScoreQueueURL),
			MaxNumberOfMessages: 5,
			WaitTimeSeconds:     10,
			VisibilityTimeout:   90,
		})
		if err != nil {
			if ctx.Err() != nil {
				return ctx.Err()
			}
			log.Printf("score receive: %v", err)
			time.Sleep(2 * time.Second)
			continue
		}
		for _, msg := range out.Messages {
			sem <- struct{}{}
			m := msg
			go func() {
				defer func() { <-sem }()
				if err := processScoreWithRetry(ctx, cfg, db, rdb, aws.ToString(m.Body)); err != nil {
					log.Printf("score job failed: %v", err)
					return
				}
				_, _ = awsClients.SQS.DeleteMessage(ctx, &sqs.DeleteMessageInput{
					QueueUrl:      aws.String(cfg.ScoreQueueURL),
					ReceiptHandle: m.ReceiptHandle,
				})
			}()
		}
	}
}

func processScoreWithRetry(ctx context.Context, cfg Config, db *DB, rdb *redis.Client, body string) error {
	var last error
	for attempt := 0; attempt < 3; attempt++ {
		if attempt > 0 {
			time.Sleep(time.Duration(1<<attempt) * time.Second)
		}
		last = processScore(ctx, cfg, db, rdb, body)
		if last == nil {
			return nil
		}
		log.Printf("score attempt %d: %v", attempt+1, last)
	}
	return last
}

func processScore(ctx context.Context, cfg Config, db *DB, rdb *redis.Client, body string) error {
	var msg scoreMsg
	if err := json.Unmarshal([]byte(body), &msg); err != nil {
		return err
	}
	raw, err := rdb.Get(ctx, "score_payload:"+msg.InterviewID).Result()
	if err != nil {
		return err
	}
	var payload scorePayload
	if err := json.Unmarshal([]byte(raw), &payload); err != nil {
		return err
	}

	// Interview row may be missing if Stage-1 ran without Postgres; insert a stub.
	if err := db.EnsureInterviewExists(ctx, msg.InterviewID); err != nil {
		return err
	}

	result, err := JudgeInterview(ctx, cfg, payload.Transcript, payload.JobDescription)
	if err != nil {
		return err
	}
	return db.SaveInterviewResult(ctx, msg.InterviewID, payload.Transcript, result.PerAnswer, result.OverallScore, result.Summary)
}
