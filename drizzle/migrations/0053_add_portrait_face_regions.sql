-- NULL denotes unavailable detection. An empty JSON array denotes no faces.
ALTER TABLE `ai_portraits` ADD COLUMN `face_regions` text;
