-- 059_meter_views.sql
-- PAYWALL SHADOW METER (publisher direction 2026-12-14).
--
-- Records which DISTINCT articles each anonymous reader opens per calendar
-- month, so we can see the real distribution of articles-read-per-reader
-- BEFORE deciding on a metered paywall (3-5 free articles/month, $1/mo).
-- Measurement only: nothing is ever blocked.
--
-- Reader identity = `ssp_reader`, a random HttpOnly cookie set by middleware
-- on every browser (one device/browser = one reader; that is exactly the
-- identity a cookie-metered paywall would enforce against, so the numbers
-- translate directly). The story-view beacon (/api/track/view) passes it to
-- record_meter_view alongside the existing increment_story_view call.
--
-- Months are EASTERN calendar months (same publisher direction as the
-- 054 day buckets). Re-reading the same article in a month is free: the PK
-- dedupes, matching how metered paywalls count.
--
-- Row volume: ~1.5 articles/visit at current traffic => roughly 60-90k
-- rows/month. Prune months older than a year whenever we feel like it:
--   DELETE FROM public.meter_views WHERE month < date_trunc('month', now() - interval '12 months')::date;
--
-- Idempotent; apply manually in the Supabase SQL editor (same as 002-058).

CREATE TABLE IF NOT EXISTS public.meter_views (
  reader_id    uuid NOT NULL,
  month        date NOT NULL,  -- first of the ET calendar month
  story_id     uuid NOT NULL REFERENCES public.stories(id) ON DELETE CASCADE,
  first_viewed timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (reader_id, month, story_id)
);

CREATE INDEX IF NOT EXISTS meter_views_month_idx ON public.meter_views (month);

-- Service-role only (beacon route + portal queries use the admin client);
-- no public policies — same posture as story_views/site_views.
ALTER TABLE public.meter_views ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.record_meter_view(p_reader uuid, p_story uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  INSERT INTO public.meter_views (reader_id, month, story_id)
  VALUES (p_reader, date_trunc('month', (now() AT TIME ZONE 'America/New_York'))::date, p_story)
  ON CONFLICT (reader_id, month, story_id) DO NOTHING;
$$;

-- Distribution for the portal card: how many readers opened exactly N
-- distinct articles in the given month.
CREATE OR REPLACE FUNCTION public.meter_distribution(p_month date)
RETURNS TABLE (articles bigint, readers bigint)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT t.n AS articles, count(*) AS readers
  FROM (
    SELECT count(*) AS n
    FROM public.meter_views
    WHERE month = p_month
    GROUP BY reader_id
  ) t
  GROUP BY t.n
  ORDER BY t.n;
$$;

-- Sanity:
-- SELECT * FROM public.meter_distribution(date_trunc('month', (now() AT TIME ZONE 'America/New_York'))::date);
