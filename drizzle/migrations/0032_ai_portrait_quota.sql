-- AI Portrait Draw quota fields migration
-- Adds separate fields for lifetime and monthly image generation quota tracking

-- Add image_gen_lifetime_used column (free tier: 3 times lifetime)
ALTER TABLE user_quotas ADD COLUMN image_gen_lifetime_used INTEGER NOT NULL DEFAULT 0;

-- Add image_gen_monthly_used column (Pro tier: 30 times per month)
ALTER TABLE user_quotas ADD COLUMN image_gen_monthly_used INTEGER NOT NULL DEFAULT 0;

-- Migrate existing data: move image_gen_used to image_gen_lifetime_used
-- (since existing usage was tracking lifetime free quota)
UPDATE user_quotas SET image_gen_lifetime_used = image_gen_used WHERE image_gen_used > 0;
