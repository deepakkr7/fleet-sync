CREATE TABLE telemetry (
  device_id uuid NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  message_id uuid NOT NULL,
  ts timestamptz NOT NULL,
  battery double precision NOT NULL CHECK (battery BETWEEN 0 AND 100),
  temperature double precision NOT NULL CHECK (temperature BETWEEN -100 AND 200),
  status text NOT NULL CHECK (status IN ('ok','warning','error')),
  received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (device_id,message_id)
);
CREATE INDEX telemetry_device_ts_idx ON telemetry(device_id,ts,message_id);
