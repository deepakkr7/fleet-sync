CREATE TABLE commands (
  id uuid PRIMARY KEY,
  device_id uuid NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  request_id uuid NOT NULL,
  type text NOT NULL CHECK (type IN ('ping','set_interval')),
  payload jsonb NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','delivered','acked','failed','timeout')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 3),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz NOT NULL DEFAULT clock_timestamp() + interval '60 seconds',
  next_attempt_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  acked_at timestamptz,
  UNIQUE(device_id,request_id)
);
CREATE INDEX commands_pending_idx ON commands(device_id,created_at) WHERE status IN ('pending','delivered');
