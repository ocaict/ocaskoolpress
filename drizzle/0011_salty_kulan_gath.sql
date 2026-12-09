ALTER TABLE "payments" ADD COLUMN "payer_name" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "class_arm_id" text;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_class_arm_id_class_arms_id_fk" FOREIGN KEY ("class_arm_id") REFERENCES "public"."class_arms"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "users_class_arm_idx" ON "users" USING btree ("class_arm_id");