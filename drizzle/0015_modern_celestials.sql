CREATE TABLE "bank_transfers" (
	"id" text PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL,
	"student_virtual_account_id" text,
	"amount" integer NOT NULL,
	"bank_name" text NOT NULL,
	"bank_code" text NOT NULL,
	"account_number" text NOT NULL,
	"narration" text,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"matched_invoice_id" text,
	"matched_payment_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "student_virtual_accounts" (
	"id" text PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL,
	"student_id" text NOT NULL,
	"bank_name" text NOT NULL,
	"bank_code" text NOT NULL,
	"account_number" text NOT NULL,
	"account_name" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "student_virtual_accounts_account_number_unique" UNIQUE("account_number")
);
--> statement-breakpoint
ALTER TABLE "bank_transfers" ADD CONSTRAINT "bank_transfers_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_transfers" ADD CONSTRAINT "bank_transfers_student_virtual_account_id_student_virtual_accounts_id_fk" FOREIGN KEY ("student_virtual_account_id") REFERENCES "public"."student_virtual_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_transfers" ADD CONSTRAINT "bank_transfers_matched_invoice_id_invoices_id_fk" FOREIGN KEY ("matched_invoice_id") REFERENCES "public"."invoices"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_transfers" ADD CONSTRAINT "bank_transfers_matched_payment_id_payments_id_fk" FOREIGN KEY ("matched_payment_id") REFERENCES "public"."payments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_virtual_accounts" ADD CONSTRAINT "student_virtual_accounts_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_virtual_accounts" ADD CONSTRAINT "student_virtual_accounts_student_id_users_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bank_transfers_school_idx" ON "bank_transfers" USING btree ("school_id");--> statement-breakpoint
CREATE INDEX "bank_transfers_sva_idx" ON "bank_transfers" USING btree ("student_virtual_account_id");--> statement-breakpoint
CREATE INDEX "bank_transfers_received_idx" ON "bank_transfers" USING btree ("received_at");--> statement-breakpoint
CREATE INDEX "student_virtual_accounts_school_idx" ON "student_virtual_accounts" USING btree ("school_id");--> statement-breakpoint
CREATE INDEX "student_virtual_accounts_student_idx" ON "student_virtual_accounts" USING btree ("student_id");--> statement-breakpoint
CREATE UNIQUE INDEX "student_virtual_accounts_account_unique" ON "student_virtual_accounts" USING btree ("account_number");