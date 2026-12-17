-- The transfer window no longer exists: drop its columns.

ALTER TABLE "editions" DROP COLUMN IF EXISTS "transfer_opens_at";--> statement-breakpoint
ALTER TABLE "editions" DROP COLUMN IF EXISTS "transfer_closes_at";
