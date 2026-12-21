-- Additive schema support for immutable Our Engine feature snapshots.
-- Safe to review and apply separately; this file has NOT been applied to production.
-- Existing rows receive an empty object, not fabricated historical features.
ALTER TABLE public.engine_prediction_versions
  ADD COLUMN IF NOT EXISTS feature_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.engine_prediction_versions
  ADD COLUMN IF NOT EXISTS feature_snapshot_schema text;

COMMENT ON COLUMN public.engine_prediction_versions.feature_snapshot IS
  'Immutable model inputs captured at forecast time. Existing rows with {} are legacy and are not historically replayable.';

COMMENT ON COLUMN public.engine_prediction_versions.feature_snapshot_schema IS
  'Versioned schema identifier for feature_snapshot; null/empty indicates a legacy forecast without a complete input snapshot.';
