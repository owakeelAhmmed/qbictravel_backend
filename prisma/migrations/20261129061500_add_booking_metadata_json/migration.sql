-- Add nullable JSONB metadata column to Booking for historical pricing snapshots (e.g., atvPricingSnapshot)
ALTER TABLE "Booking" ADD COLUMN IF NOT EXISTS "metadata" JSONB;
