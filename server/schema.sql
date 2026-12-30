CREATE EXTENSION IF NOT EXISTS vector;
CREATE TABLE IF NOT EXISTS qp_users(
  id uuid PRIMARY KEY, name text NOT NULL DEFAULT 'Guest Analyst',
  email text UNIQUE, password text, owner boolean NOT NULL DEFAULT false,
  created_at timestamptz DEFAULT now()
);
CREATE TABLE IF NOT EXISTS qp_sessions(
  token text PRIMARY KEY, user_id uuid NOT NULL REFERENCES qp_users ON DELETE CASCADE,
  expires timestamptz NOT NULL DEFAULT now()+interval '30 days'
);
CREATE TABLE IF NOT EXISTS qp_sources(
  id uuid PRIMARY KEY,user_id uuid NOT NULL REFERENCES qp_users ON DELETE CASCADE,
  name text NOT NULL, columns jsonb NOT NULL, size integer NOT NULL,
  created_at timestamptz DEFAULT now()
);
CREATE TABLE IF NOT EXISTS qp_data(
  source_id uuid REFERENCES qp_sources ON DELETE CASCADE, data jsonb NOT NULL
);
CREATE INDEX IF NOT EXISTS qp_data_source ON qp_data(source_id);
CREATE TABLE IF NOT EXISTS qp_runs(
  id uuid PRIMARY KEY,user_id uuid NOT NULL REFERENCES qp_users ON DELETE CASCADE, source text NOT NULL,
  question text NOT NULL, result jsonb NOT NULL, embedding vector(384), encoder text,
  saved boolean NOT NULL DEFAULT false, pinned boolean NOT NULL DEFAULT false, rating smallint,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS qp_history ON qp_runs(user_id,source,created_at DESC);
CREATE TABLE IF NOT EXISTS qp_sales(
  order_id integer PRIMARY KEY, ordered_at date NOT NULL, customer_id text, product text,
  category text, region text, channel text, quantity integer, revenue numeric(12,2), profit numeric(12,2)
);
CREATE INDEX IF NOT EXISTS qp_days ON qp_sales(ordered_at);
