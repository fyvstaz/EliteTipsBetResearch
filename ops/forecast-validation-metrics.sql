-- Read-only forecast validation diagnostics.
-- Only immutable production saves with server-recorded timestamps and settled outcomes are included.
-- Fair odds are not bookmaker prices; these queries do not calculate ROI or CLV.

WITH settled AS (
  SELECT
    v.model_version,
    v.category,
    v.model_market,
    v.probability::double precision AS p,
    CASE WHEN upper(a.status) = 'WON' THEN 1.0 ELSE 0.0 END AS y,
    v.prediction_timestamp,
    v.kickoff
  FROM public.engine_prediction_versions v
  JOIN public.engine_prediction_archive a
    ON a.id = v.archive_prediction_id
  WHERE v.version_origin = 'production_save'
    AND v.timestamp_quality = 'server_recorded'
    AND upper(a.status) IN ('WON', 'LOST')
    AND v.probability BETWEEN 0 AND 1
)
SELECT
  model_version,
  category,
  model_market,
  count(*) AS n,
  round((avg(y) * 100)::numeric, 1) AS hit_rate_pct,
  round((avg(p) * 100)::numeric, 1) AS mean_predicted_pct,
  round(avg((p - y) * (p - y))::numeric, 4) AS brier_score,
  round(avg(-(y * ln(greatest(p, 0.000001))
    + (1 - y) * ln(greatest(1 - p, 0.000001))))::numeric, 4) AS log_loss,
  count(*) FILTER (WHERE kickoff IS NOT NULL AND prediction_timestamp < kickoff) AS pre_kickoff_records
FROM settled
GROUP BY model_version, category, model_market
HAVING count(*) >= 5
ORDER BY model_version DESC, n DESC;

WITH settled AS (
  SELECT
    v.model_version,
    v.probability::double precision AS p,
    CASE WHEN upper(a.status) = 'WON' THEN 1.0 ELSE 0.0 END AS y
  FROM public.engine_prediction_versions v
  JOIN public.engine_prediction_archive a
    ON a.id = v.archive_prediction_id
  WHERE v.version_origin = 'production_save'
    AND v.timestamp_quality = 'server_recorded'
    AND upper(a.status) IN ('WON', 'LOST')
    AND v.probability BETWEEN 0 AND 1
)
SELECT
  model_version,
  CASE
    WHEN p < 0.60 THEN 'below 60%'
    WHEN p < 0.70 THEN '60-69%'
    WHEN p < 0.80 THEN '70-79%'
    WHEN p < 0.90 THEN '80-89%'
    ELSE '90-100%'
  END AS probability_band,
  count(*) AS n,
  round((avg(p) * 100)::numeric, 1) AS mean_predicted_pct,
  round((avg(y) * 100)::numeric, 1) AS observed_pct
FROM settled
GROUP BY model_version, probability_band
ORDER BY model_version DESC, probability_band;
