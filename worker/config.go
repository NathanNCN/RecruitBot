package main

import (
	"os"
	"strings"
)

type Config struct {
	DatabaseURL    string
	RedisURL       string
	AWSEndpoint    string
	AWSRegion      string
	AWSAccessKey   string
	AWSSecretKey   string
	S3Bucket       string
	ResumeQueueURL string
	ScoreQueueURL  string
	OpenAIKey      string
	MockLLM        bool
	Concurrency    int
}

func LoadConfig() Config {
	mock := strings.EqualFold(os.Getenv("MOCK_LLM"), "true") || os.Getenv("OPENAI_API_KEY") == ""
	// Empty AWS_ENDPOINT_URL = real AWS. Only LocalStack when explicitly set.
	endpoint := strings.TrimSpace(os.Getenv("AWS_ENDPOINT_URL"))
	return Config{
		DatabaseURL:    getenv("DATABASE_URL", "postgres://recruitbot:recruitbot@localhost:5432/recruitbot?sslmode=disable"),
		RedisURL:       getenv("REDIS_URL", "redis://localhost:6380/0"),
		AWSEndpoint:    endpoint,
		AWSRegion:      getenv("AWS_REGION", "us-east-1"),
		AWSAccessKey:   getenv("AWS_ACCESS_KEY_ID", ""),
		AWSSecretKey:   getenv("AWS_SECRET_ACCESS_KEY", ""),
		S3Bucket:       getenv("S3_BUCKET", "recruitbot-resumes"),
		ResumeQueueURL: getenv("SQS_RESUME_QUEUE_URL", ""),
		ScoreQueueURL:  getenv("SQS_SCORE_QUEUE_URL", ""),
		OpenAIKey:      os.Getenv("OPENAI_API_KEY"),
		MockLLM:        mock,
		Concurrency:    envInt("WORKER_CONCURRENCY", 4),
	}
}

func getenv(k, def string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return def
}
