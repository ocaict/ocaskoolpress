CREATE TABLE "discounts" (
	"id" text PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL,
	"name" text NOT NULL,
	"type" text NOT NULL,
	"value" integer NOT NULL,
	"appliesTo" text NOT NULL,
	"class_arm_id" text,
	"academic_term_id" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fee_heads" (
	"id" text PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fee_structure_items" (
	"id" text PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL,
	"fee_structure_id" text NOT NULL,
	"fee_head_id" text NOT NULL,
	"amount" integer NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fee_structures" (
	"id" text PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL,
	"name" text NOT NULL,
	"class_arm_id" text NOT NULL,
	"academic_term_id" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "invoice_items" (
	"id" text PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL,
	"invoice_id" text NOT NULL,
	"fee_head_id" text NOT NULL,
	"description" text,
	"amount" integer NOT NULL,
	"discount_amount" integer DEFAULT 0 NOT NULL,
	"discount_reason" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "invoices" (
	"id" text PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL,
	"student_id" text NOT NULL,
	"fee_structure_id" text NOT NULL,
	"due_date" timestamp with time zone,
	"status" text DEFAULT 'open' NOT NULL,
	"total_amount" integer DEFAULT 0 NOT NULL,
	"paid_amount" integer DEFAULT 0 NOT NULL,
	"balance_amount" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "paymentAllocations" (
	"id" text PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL,
	"payment_id" text NOT NULL,
	"invoice_item_id" text NOT NULL,
	"allocated_amount" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "receipts" (
	"id" text PRIMARY KEY NOT NULL,
	"school_id" text NOT NULL,
	"payment_id" text NOT NULL,
	"receipt_number" text NOT NULL,
	"student_id" text NOT NULL,
	"amount" integer NOT NULL,
	"currency" text DEFAULT 'NGN' NOT NULL,
	"payment_method" text DEFAULT 'cash' NOT NULL,
	"received_by" text,
	"payment_date" timestamp with time zone NOT NULL,
	"description" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "fee_head_id" text;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "invoice_id" text;--> statement-breakpoint
ALTER TABLE "receipts" ADD CONSTRAINT "receipts_received_by_users_id_fk" FOREIGN KEY ("received_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "discounts_school_idx" ON "discounts" USING btree ("school_id");--> statement-breakpoint
CREATE INDEX "discounts_type_idx" ON "discounts" USING btree ("type");--> statement-breakpoint
CREATE UNIQUE INDEX "discounts_name_key" ON "discounts" USING btree ("school_id","name");--> statement-breakpoint
CREATE INDEX "fee_heads_school_idx" ON "fee_heads" USING btree ("school_id");--> statement-breakpoint
CREATE UNIQUE INDEX "fee_heads_name_key" ON "fee_heads" USING btree ("school_id","name");--> statement-breakpoint
CREATE INDEX "fee_structure_items_school_idx" ON "fee_structure_items" USING btree ("school_id");--> statement-breakpoint
CREATE INDEX "fee_structure_items_structure_idx" ON "fee_structure_items" USING btree ("fee_structure_id");--> statement-breakpoint
CREATE INDEX "fee_structure_items_fee_head_idx" ON "fee_structure_items" USING btree ("fee_head_id");--> statement-breakpoint
CREATE UNIQUE INDEX "fee_structure_items_slot_key" ON "fee_structure_items" USING btree ("fee_structure_id","fee_head_id");--> statement-breakpoint
CREATE INDEX "fee_structures_school_idx" ON "fee_structures" USING btree ("school_id");--> statement-breakpoint
CREATE INDEX "fee_structures_class_arm_idx" ON "fee_structures" USING btree ("class_arm_id");--> statement-breakpoint
CREATE INDEX "fee_structures_term_idx" ON "fee_structures" USING btree ("academic_term_id");--> statement-breakpoint
CREATE UNIQUE INDEX "fee_structures_slot_key" ON "fee_structures" USING btree ("school_id","class_arm_id","academic_term_id");--> statement-breakpoint
CREATE INDEX "invoice_items_school_idx" ON "invoice_items" USING btree ("school_id");--> statement-breakpoint
CREATE INDEX "invoice_items_invoice_idx" ON "invoice_items" USING btree ("invoice_id");--> statement-breakpoint
CREATE INDEX "invoice_items_fee_head_idx" ON "invoice_items" USING btree ("fee_head_id");--> statement-breakpoint
CREATE UNIQUE INDEX "invoice_items_slot_key" ON "invoice_items" USING btree ("invoice_id","fee_head_id");--> statement-breakpoint
CREATE INDEX "invoices_school_idx" ON "invoices" USING btree ("school_id");--> statement-breakpoint
CREATE INDEX "invoices_student_idx" ON "invoices" USING btree ("student_id");--> statement-breakpoint
CREATE INDEX "invoices_structure_idx" ON "invoices" USING btree ("fee_structure_id");--> statement-breakpoint
CREATE UNIQUE INDEX "invoices_slot_key" ON "invoices" USING btree ("school_id","student_id","fee_structure_id");--> statement-breakpoint
CREATE INDEX "paymentAllocations_school_idx" ON "paymentAllocations" USING btree ("school_id");--> statement-breakpoint
CREATE INDEX "paymentAllocations_payment_idx" ON "paymentAllocations" USING btree ("payment_id");--> statement-breakpoint
CREATE INDEX "paymentAllocations_item_idx" ON "paymentAllocations" USING btree ("invoice_item_id");--> statement-breakpoint
CREATE UNIQUE INDEX "paymentAllocations_slot_key" ON "paymentAllocations" USING btree ("payment_id","invoice_item_id");--> statement-breakpoint
CREATE INDEX "receipts_school_idx" ON "receipts" USING btree ("school_id");--> statement-breakpoint
CREATE INDEX "receipts_payment_idx" ON "receipts" USING btree ("payment_id");--> statement-breakpoint
CREATE INDEX "receipts_student_idx" ON "receipts" USING btree ("student_id");--> statement-breakpoint
CREATE UNIQUE INDEX "receipts_receipt_number_key" ON "receipts" USING btree ("school_id","receipt_number");--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_fee_head_id_fee_heads_id_fk" FOREIGN KEY ("fee_head_id") REFERENCES "public"."fee_heads"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_invoice_id_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."invoices"("id") ON DELETE set null ON UPDATE no action;