package main

import (
	"context"
	"log"
	"os"
	"os/signal"
	"strconv"
	"syscall"
	"time"
)

func main() {
	log.Println("worker starting")
	cfg := LoadConfig()

	ctx, cancel := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer cancel()

	db, err := NewDB(ctx, cfg.DatabaseURL)
	if err != nil {
		log.Fatalf("db: %v", err)
	}
	defer db.Close()

	rdb := NewRedis(cfg.RedisURL)
	defer rdb.Close()

	aws, err := NewAWS(ctx, cfg)
	if err != nil {
		log.Fatalf("aws: %v", err)
	}

	concurrency := cfg.Concurrency
	if concurrency < 1 {
		concurrency = 2
	}

	errCh := make(chan error, 2)
	go func() {
		errCh <- runResumeConsumer(ctx, cfg, aws, db, concurrency)
	}()
	go func() {
		errCh <- runScoreConsumer(ctx, cfg, aws, db, rdb, concurrency)
	}()

	select {
	case <-ctx.Done():
		log.Println("worker shutting down")
	case err := <-errCh:
		if err != nil && ctx.Err() == nil {
			log.Printf("consumer exited: %v", err)
		}
	}

	// allow in-flight work a moment
	time.Sleep(500 * time.Millisecond)
}

func envInt(key string, fallback int) int {
	v := os.Getenv(key)
	if v == "" {
		return fallback
	}
	n, err := strconv.Atoi(v)
	if err != nil {
		return fallback
	}
	return n
}
