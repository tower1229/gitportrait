-- Hard migration: invalidate legacy time stats that may contain empty shell records.
-- Users must re-fetch time statistics from Settings after this migration.

UPDATE github_extended_datas
SET
  time_stats_data = NULL,
  time_stats_count = 0,
  time_stats_fetched_at = NULL,
  time_stats_sync_state = NULL
WHERE time_stats_data IS NOT NULL;
