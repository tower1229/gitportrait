DROP INDEX `contribute_datas_username_unique`;--> statement-breakpoint
CREATE UNIQUE INDEX `contribute_datas_user_id_unique` ON `contribute_datas` (`user_id`);--> statement-breakpoint
ALTER TABLE `contribute_datas` DROP COLUMN `username`;--> statement-breakpoint
ALTER TABLE `share_links` DROP COLUMN `github_username`;