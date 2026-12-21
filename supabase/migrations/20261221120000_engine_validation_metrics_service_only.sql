-- Internal validation metrics are backend-only. Browser roles must not read or write this table.
ALTER TABLE public.engine_validation_lead_time_metrics ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.engine_validation_lead_time_metrics FROM PUBLIC, anon, authenticated;
GRANT ALL PRIVILEGES ON TABLE public.engine_validation_lead_time_metrics TO service_role;
