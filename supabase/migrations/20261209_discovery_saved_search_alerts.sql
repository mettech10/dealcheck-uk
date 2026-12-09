-- P3-09: saved-search email alerts for Deal Discovery.
-- A saved search is a recurring discovery_searches row; these columns hold
-- the alert thresholds and delivery state. discovery_alert_sent makes each
-- listing alert at most once per search. platform_events is the first
-- table of the event bus (search.matched).

ALTER TABLE discovery_searches
  ADD COLUMN IF NOT EXISTS alert_enabled BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS alert_min_gross_yield NUMERIC(5,2),
  ADD COLUMN IF NOT EXISTS alert_min_score INTEGER CHECK (alert_min_score IS NULL OR alert_min_score BETWEEN 0 AND 100),
  ADD COLUMN IF NOT EXISTS alert_unsubscribed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS alert_last_sent_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS alert_baseline_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS discovery_alert_sent (
  search_id UUID NOT NULL REFERENCES discovery_searches(id) ON DELETE CASCADE,
  -- 'p:<canonical property id>' or 'u:<normalised listing url>'
  listing_key TEXT NOT NULL,
  -- 'email' = included in an alert email; 'baseline' = already present when alerts were switched on
  kind VARCHAR(10) NOT NULL CHECK (kind IN ('email', 'baseline')),
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (search_id, listing_key)
);

CREATE TABLE IF NOT EXISTS platform_events (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  name VARCHAR(64) NOT NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_platform_events_name_created ON platform_events (name, created_at DESC);

-- Service role only: no client policies.
ALTER TABLE discovery_alert_sent ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform_events ENABLE ROW LEVEL SECURITY;
