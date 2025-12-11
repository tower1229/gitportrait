ALTER TABLE `github_extended_datas` ADD `project_type_data` text;--> statement-breakpoint
ALTER TABLE `github_extended_datas` ADD `tech_stack_data` text;--> statement-breakpoint
ALTER TABLE `github_extended_datas` ADD `analysis_metadata` text;--> statement-breakpoint
ALTER TABLE `github_extended_datas` ADD `analysis_version` text DEFAULT '1.0.0' NOT NULL;--> statement-breakpoint
ALTER TABLE `github_extended_datas` ADD `last_analyzed_at` integer;