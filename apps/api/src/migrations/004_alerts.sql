CREATE TABLE alert_rules (
  device_id uuid NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  metric text NOT NULL CHECK (metric IN ('battery','temperature')),
  threshold double precision NOT NULL,
  enabled boolean NOT NULL,
  last_evaluated_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(device_id,metric),
  CHECK ((metric='battery' AND threshold BETWEEN 0 AND 100) OR
         (metric='temperature' AND threshold BETWEEN -100 AND 200))
);
CREATE TABLE alerts (
  id uuid PRIMARY KEY,
  device_id uuid NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  metric text NOT NULL CHECK (metric IN ('battery','temperature')),
  threshold double precision NOT NULL,
  value double precision NOT NULL,
  triggered_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  resolved_at timestamptz,
  resolution text CHECK (resolution IN ('recovered','configuration_changed')),
  CHECK ((resolved_at IS NULL) = (resolution IS NULL))
);
CREATE UNIQUE INDEX alerts_active_idx ON alerts(device_id,metric) WHERE resolved_at IS NULL;
CREATE INDEX alerts_history_idx ON alerts(device_id,created_at DESC,id);
