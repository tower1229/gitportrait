-- Drop data_version column from github_extended_datas table
-- This field was not used in business logic and only stored metadata
ALTER TABLE `github_extended_datas` DROP COLUMN `data_version`;

