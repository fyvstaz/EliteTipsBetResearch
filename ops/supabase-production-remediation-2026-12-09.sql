-- XKP / EliteTipsBetResearch production remediation
-- Apply once in the Supabase SQL Editor for project rtufztdnqehmttzrsded.
-- Safe, additive schema changes; no prediction/archive rows are deleted.

-- Lock the lead-time validation metrics table to backend service-role access.
ALTER TABLE public.engine_validation_lead_time_metrics ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.engine_validation_lead_time_metrics
  FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE
  ON TABLE public.engine_validation_lead_time_metrics TO service_role;

-- Structured, immutable model-input summary for every new forecast version.
-- Existing rows receive {} rather than fabricated historical inputs.
ALTER TABLE public.engine_prediction_versions
  ADD COLUMN IF NOT EXISTS feature_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.engine_prediction_versions
  ADD COLUMN IF NOT EXISTS feature_snapshot_schema text NOT NULL DEFAULT 'v1';

-- Verify RLS and the intended role grants.
SELECT c.relname, c.relrowsecurity
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname = 'engine_validation_lead_time_metrics';

SELECT grantee, privilege_type
FROM information_schema.role_table_grants
WHERE table_schema = 'public'
  AND table_name = 'engine_validation_lead_time_metrics'
ORDER BY grantee, privilege_type;

-- Verify the structured snapshot columns exist.
SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'engine_prediction_versions'
  AND column_name IN ('feature_snapshot', 'feature_snapshot_schema')
ORDER BY column_name;
