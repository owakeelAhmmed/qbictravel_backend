-- Additive migration for flexible checkout payment methods, deposit tracking, and manual payment links

-- 1. Extend PaymentMethod enum
ALTER TYPE "PaymentMethod" ADD VALUE IF NOT EXISTS 'CREDIT_CARD_LINK';
ALTER TYPE "PaymentMethod" ADD VALUE IF NOT EXISTS 'WISE';
ALTER TYPE "PaymentMethod" ADD VALUE IF NOT EXISTS 'REVOLUT';
ALTER TYPE "PaymentMethod" ADD VALUE IF NOT EXISTS 'CRYPTO';

-- 2. Add receiptUrl and paymentDate to Payment
ALTER TABLE "Payment"
  ADD COLUMN IF NOT EXISTS "receiptUrl" TEXT,
  ADD COLUMN IF NOT EXISTS "paymentDate" TIMESTAMP(3);

-- 3. Add manual/automatic link metadata to PaymentLink
ALTER TABLE "PaymentLink"
  ADD COLUMN IF NOT EXISTS "externalUrl" TEXT,
  ADD COLUMN IF NOT EXISTS "provider" TEXT,
  ADD COLUMN IF NOT EXISTS "mode" TEXT NOT NULL DEFAULT 'AUTOMATIC',
  ADD COLUMN IF NOT EXISTS "amount" DECIMAL(10, 2),
  ADD COLUMN IF NOT EXISTS "sentAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "sentToEmail" TEXT,
  ADD COLUMN IF NOT EXISTS "notes" TEXT;

-- 4. Add depositRequiredAmount to Booking
ALTER TABLE "Booking"
  ADD COLUMN IF NOT EXISTS "depositRequiredAmount" DECIMAL(10, 2);
