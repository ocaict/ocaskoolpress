CREATE TABLE IF NOT EXISTS "exam_subjects" (
	"id" text PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL,
	"exam_id" text NOT NULL,
	"subject_id" text NOT NULL,
	"class_subject_id" text,
	"component_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"max_score" integer DEFAULT 100 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "exams" (
	"id" text PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL,
	"term_id" text NOT NULL,
	"arm_id" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"starts_on" date,
	"ends_on" date,
	"is_published" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "mark_change_log" (
	"id" text PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL,
	"result_id" text NOT NULL,
	"actor_id" text,
	"old_score" integer,
	"new_score" integer,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "report_cards" (
	"id" text PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL,
	"exam_id" text NOT NULL,
	"student_id" text NOT NULL,
	"teacher_comment" text,
	"principal_comment" text,
	"is_published" boolean DEFAULT false NOT NULL,
	"published_at" timestamp with time zone,
	"verification_token_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "results" (
	"id" text PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL,
	"exam_subject_id" text NOT NULL,
	"student_id" text NOT NULL,
	"component_id" text NOT NULL,
	"score" integer,
	"is_exempt" boolean DEFAULT false NOT NULL,
	"entered_by" text,
	"entered_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "student_term_summaries" (
	"id" text PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL,
	"exam_id" text NOT NULL,
	"student_id" text NOT NULL,
	"total_score" integer DEFAULT 0 NOT NULL,
	"total_max" integer DEFAULT 0 NOT NULL,
	"average_pct" integer DEFAULT 0 NOT NULL,
	"position" integer,
	"class_size" integer,
	"subjects_entered" integer DEFAULT 0 NOT NULL,
	"subjects_expected" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "verification_tokens" (
	"id" text PRIMARY KEY NOT NULL,
	"token" text NOT NULL,
	"school_id" text NOT NULL,
	"exam_id" text NOT NULL,
	"student_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "exam_subjects_school_idx" ON "exam_subjects" USING btree ("school_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "exam_subjects_exam_idx" ON "exam_subjects" USING btree ("exam_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "exam_subjects_subject_idx" ON "exam_subjects" USING btree ("subject_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "exam_subjects_slot_key" ON "exam_subjects" USING btree ("exam_id","subject_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "exams_school_idx" ON "exams" USING btree ("school_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "exams_term_idx" ON "exams" USING btree ("term_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "exams_arm_idx" ON "exams" USING btree ("arm_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "mark_change_log_school_idx" ON "mark_change_log" USING btree ("school_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "mark_change_log_result_idx" ON "mark_change_log" USING btree ("result_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "report_cards_school_idx" ON "report_cards" USING btree ("school_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "report_cards_exam_idx" ON "report_cards" USING btree ("exam_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "report_cards_student_idx" ON "report_cards" USING btree ("student_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "report_cards_slot_key" ON "report_cards" USING btree ("exam_id","student_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "results_school_idx" ON "results" USING btree ("school_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "results_exam_subject_idx" ON "results" USING btree ("exam_subject_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "results_student_idx" ON "results" USING btree ("student_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "results_component_idx" ON "results" USING btree ("component_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "results_slot_key" ON "results" USING btree ("exam_subject_id","student_id","component_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "student_term_summaries_school_idx" ON "student_term_summaries" USING btree ("school_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "student_term_summaries_exam_idx" ON "student_term_summaries" USING btree ("exam_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "student_term_summaries_student_idx" ON "student_term_summaries" USING btree ("student_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "student_term_summaries_slot_key" ON "student_term_summaries" USING btree ("exam_id","student_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "verification_tokens_school_idx" ON "verification_tokens" USING btree ("school_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "verification_tokens_token_key" ON "verification_tokens" USING btree ("token");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "verification_tokens_exam_idx" ON "verification_tokens" USING btree ("exam_id");