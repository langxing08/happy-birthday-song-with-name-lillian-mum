-- Tier A identity (owner request orq_r27p7htp3u): the free 20-second short
-- preview can sing the chosen relationship, so the job row stores it and the
-- cache key (v3) includes it. Existing rows keep '' (name-only behaviour).
ALTER TABLE vocal_jobs ADD COLUMN relationship TEXT NOT NULL DEFAULT '';
