-- P3-10: portfolio review reminders and index-linked value updates.

ALTER TABLE portfolio_properties
  -- Mortgage fix expiry; one reminder email per date, 6 months ahead.
  ADD COLUMN IF NOT EXISTS mortgage_fix_end_date DATE,
  ADD COLUMN IF NOT EXISTS fix_reminder_sent_for DATE,
  -- Opt-in monthly value update from the local authority's UK HPI.
  ADD COLUMN IF NOT EXISTS auto_value_update BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS value_source VARCHAR(10) DEFAULT 'user',  -- user | hpi
  ADD COLUMN IF NOT EXISTS value_updated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS hpi_region VARCHAR(120),
  ADD COLUMN IF NOT EXISTS hpi_base_value DECIMAL(12,2),
  ADD COLUMN IF NOT EXISTS hpi_base_index DECIMAL(10,4),
  ADD COLUMN IF NOT EXISTS hpi_base_month CHAR(7),
  ADD COLUMN IF NOT EXISTS hpi_last_month CHAR(7);

CREATE INDEX IF NOT EXISTS idx_portfolio_fix_end
  ON portfolio_properties(mortgage_fix_end_date) WHERE mortgage_fix_end_date IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_portfolio_auto_value
  ON portfolio_properties(auto_value_update) WHERE auto_value_update = true;
