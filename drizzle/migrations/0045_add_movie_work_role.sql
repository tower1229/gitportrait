-- Add movie_work and movie_role fields to ai_portraits table
-- These fields store the raw LLM output (work and role) instead of the full prompt
-- image_prompt remains for backward compatibility but will be optional for new records

ALTER TABLE ai_portraits ADD COLUMN movie_work TEXT;
ALTER TABLE ai_portraits ADD COLUMN movie_role TEXT;

