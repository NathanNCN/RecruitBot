package main

import (
	"context"
	"encoding/json"

	"github.com/jackc/pgx/v5/pgxpool"
)

type DB struct {
	pool *pgxpool.Pool
}

func NewDB(ctx context.Context, url string) (*DB, error) {
	pool, err := pgxpool.New(ctx, url)
	if err != nil {
		return nil, err
	}
	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		return nil, err
	}
	return &DB{pool: pool}, nil
}

func (d *DB) Close() { d.pool.Close() }

func (d *DB) GetBatch(ctx context.Context, batchID string) (jobDescription, notes string, err error) {
	err = d.pool.QueryRow(ctx, `SELECT job_description, notes FROM batches WHERE id=$1`, batchID).
		Scan(&jobDescription, &notes)
	return
}

func (d *DB) FindByHash(ctx context.Context, batchID, hash string) (existingID string, err error) {
	err = d.pool.QueryRow(ctx,
		`SELECT id::text FROM candidates WHERE batch_id=$1 AND content_hash=$2`,
		batchID, hash,
	).Scan(&existingID)
	return
}

func (d *DB) UpdateCandidateProcessed(ctx context.Context, candidateID, hash, resumeText string, profile any, fitScore float64, rationale, name, email string) error {
	profileJSON, err := json.Marshal(profile)
	if err != nil {
		return err
	}
	_, err = d.pool.Exec(ctx, `
		UPDATE candidates
		SET content_hash=$2,
		    resume_text=$3,
		    structured_profile=$4::jsonb,
		    fit_score=$5,
		    fit_rationale=$6,
		    name=CASE WHEN $7 <> '' THEN $7 ELSE name END,
		    email=CASE WHEN $8 <> '' THEN $8 ELSE email END,
		    status='scored',
		    updated_at=NOW()
		WHERE id=$1
	`, candidateID, hash, resumeText, string(profileJSON), fitScore, rationale, name, email)
	return err
}

func (d *DB) MarkCandidateFailed(ctx context.Context, candidateID, reason string) error {
	_, err := d.pool.Exec(ctx, `
		UPDATE candidates SET status='failed', fit_rationale=$2, updated_at=NOW() WHERE id=$1
	`, candidateID, reason)
	return err
}

func (d *DB) SaveInterviewResult(ctx context.Context, interviewID string, transcript, grades any, overall float64, summary string) error {
	tJSON, err := json.Marshal(transcript)
	if err != nil {
		return err
	}
	gJSON, err := json.Marshal(grades)
	if err != nil {
		return err
	}
	tx, err := d.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	_, err = tx.Exec(ctx, `
		INSERT INTO interview_results (interview_id, transcript, per_answer_grades, overall_score, summary)
		VALUES ($1, $2::jsonb, $3::jsonb, $4, $5)
		ON CONFLICT (interview_id) DO UPDATE
		SET transcript=EXCLUDED.transcript,
		    per_answer_grades=EXCLUDED.per_answer_grades,
		    overall_score=EXCLUDED.overall_score,
		    summary=EXCLUDED.summary
	`, interviewID, string(tJSON), string(gJSON), overall, summary)
	if err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `
		UPDATE interviews SET status='completed', completed_at=COALESCE(completed_at, NOW()) WHERE id=$1
	`, interviewID)
	if err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `
		UPDATE candidates c
		SET status='completed', updated_at=NOW()
		FROM interviews i
		WHERE i.id=$1 AND i.candidate_id=c.id
	`, interviewID)
	if err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func (d *DB) EnsureInterviewExists(ctx context.Context, interviewID string) error {
	var n int
	err := d.pool.QueryRow(ctx, `SELECT COUNT(1) FROM interviews WHERE id=$1`, interviewID).Scan(&n)
	if err != nil {
		return err
	}
	if n == 0 {
		_, err = d.pool.Exec(ctx, `
			INSERT INTO interviews (id, token_hash, status, completed_at)
			VALUES ($1::uuid, $2, 'awaiting_score', NOW())
			ON CONFLICT (id) DO NOTHING
		`, interviewID, "orphan-"+interviewID)
		return err
	}
	return nil
}
