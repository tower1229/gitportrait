ALTER TABLE `subscription_plans` ADD `stripe_price_id` text;--> statement-breakpoint
ALTER TABLE `subscription_plans` ADD `stripe_product_id` text;--> statement-breakpoint
ALTER TABLE `subscription_plans` ADD `updated_at` integer DEFAULT (unixepoch('now', 'subsec') * 1000) NOT NULL;