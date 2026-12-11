--> statement-breakpoint
ALTER TABLE "schools" ADD COLUMN "quiet_hours_start" integer;
--> statement-breakpoint
ALTER TABLE "schools" ADD COLUMN "quiet_hours_end" integer;
--> statement-breakpoint
ALTER TABLE "schools" ADD COLUMN "daily_send_cap" integer;
--> statement-breakpoint
CREATE VIEW "dead_letter_jobs" AS
SELECT
  jr.id,
  jr.job_id,
  jr.school_id,
  jr.status,
  jr.attempts,
  jr.max_attempts,
  jr.last_error,
  jr.started_at,
  jr.completed_at,
  jr.created_at,
  j.name AS job_name,
  j.type AS job_type,
  s.name AS school_name
FROM "job_runs" jr
JOIN "jobs" j ON j.id = jr.job_id
JOIN "schools" s ON s.id = jr.school_id
WHERE jr.status = 'failed' AND jr.attempts >= jr.max_attempts;
