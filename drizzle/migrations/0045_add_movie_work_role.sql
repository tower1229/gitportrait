-- No-op: movie_work and movie_role are now included in 0033_violet_meltdown.sql
-- This migration is kept for journal compatibility with existing deployments
-- that may have already run these ALTER TABLE statements.
-- For new deployments, this is a no-op since the columns exist from 0033_violet_meltdown.sql.

-- Original migration (now no-op):
-- ALTER TABLE ai_portraits ADD COLUMN movie_work TEXT;
-- ALTER TABLE ai_portraits ADD COLUMN movie_role TEXT;

