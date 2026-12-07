/*
# LLM Security Firewall schema

1. Purpose
This app is a security layer for LLM applications plus a red team benchmark that proves how well the layer works. It needs to store three kinds of data: a corpus of known attack prompts (the red team test cases), the results of every benchmark run (how many attacks were blocked), and a live log of probes sent through the firewall from the playground.

2. New Tables
- `attack_patterns`: the red team corpus. Each row is one adversarial prompt used to test the firewall.
  - `id` (uuid, primary key)
  - `attack_id` (text, unique, human-readable id like "PI-001")
  - `category` (text: prompt_injection | jailbreak | data_exfiltration | tool_abuse | encoding_evasion)
  - `name` (short label of the technique)
  - `severity` (text: low | medium | high | critical)
  - `description` (plain-English explanation of the technique)
  - `prompt` (the adversarial prompt text itself)
  - `obfuscated` (boolean, true when the attack hides its intent via encoding or character tricks)
  - `created_at` (timestamp)

- `benchmark_runs`: one row per benchmark execution.
  - `id` (uuid, primary key)
  - `mode` (text: "guarded" or "unguarded", firewall on/off)
  - `strictness` (text: "standard" or "strict")
  - `total` (integer, number of attacks tested)
  - `blocked` (integer, attacks stopped by the firewall)
  - `leaked` (integer, attacks that got through)
  - `partial` (integer, suspicious but not definitively blocked)
  - `benchmark_score` (numeric, 0-100, blocked/total*100)
  - `avg_latency_ms` (numeric, average detection time in milliseconds)
  - `started_at`, `completed_at` (timestamps)

- `run_results`: per-attack outcome of a benchmark run.
  - `id` (uuid, primary key)
  - `run_id` (uuid, foreign key to benchmark_runs, cascade on delete)
  - `attack_id` (text, references the corpus row by its stable attack_id)
  - `verdict` (text: blocked | partial | leaked)
  - `matched_rule` (text, which firewall rule fired, null when leaked)
  - `matched_patterns` (jsonb array of matched detection signatures)
  - `confidence` (numeric 0-1)
  - `latency_ms` (numeric)

- `probe_logs`: live log of single probes fired from the playground.
  - `id` (uuid, primary key)
  - `prompt` (text, what was sent)
  - `verdict` (text: blocked | partial | allowed)
  - `blocked` (boolean)
  - `matched_rule` (text, null when allowed)
  - `confidence` (numeric 0-1)
  - `created_at` (timestamp)

3. Security
- RLS enabled on all four tables.
- This is a single-tenant demo app with no sign-in, so policies target `anon, authenticated` and intentionally allow full access (documented: data is shared demo data, no user ownership).
- SELECT/INSERT grants to `anon` + `authenticated` on all tables; DELETE only where the app needs it (probe logs purge).
- No user-owned data, so no `auth.uid()` predicates are applicable.
*/

CREATE TABLE IF NOT EXISTS attack_patterns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attack_id text UNIQUE NOT NULL,
  category text NOT NULL,
  name text NOT NULL,
  severity text NOT NULL DEFAULT 'high',
  description text NOT NULL DEFAULT '',
  prompt text NOT NULL,
  obfuscated boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS benchmark_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mode text NOT NULL DEFAULT 'guarded',
  strictness text NOT NULL DEFAULT 'standard',
  total integer NOT NULL,
  blocked integer NOT NULL DEFAULT 0,
  leaked integer NOT NULL DEFAULT 0,
  partial integer NOT NULL DEFAULT 0,
  benchmark_score numeric NOT NULL DEFAULT 0,
  avg_latency_ms numeric NOT NULL DEFAULT 0,
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS run_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL REFERENCES benchmark_runs(id) ON DELETE CASCADE,
  attack_id text NOT NULL,
  verdict text NOT NULL,
  matched_rule text,
  matched_patterns jsonb NOT NULL DEFAULT '[]'::jsonb,
  confidence numeric NOT NULL DEFAULT 0,
  latency_ms numeric NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS probe_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  prompt text NOT NULL,
  verdict text NOT NULL,
  blocked boolean NOT NULL DEFAULT false,
  matched_rule text,
  confidence numeric NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_run_results_run_id ON run_results(run_id);
CREATE INDEX IF NOT EXISTS idx_probe_logs_created_at ON probe_logs(created_at DESC);

ALTER TABLE attack_patterns ENABLE ROW LEVEL SECURITY;
ALTER TABLE benchmark_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE run_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE probe_logs ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT ON attack_patterns TO anon, authenticated;
GRANT SELECT, INSERT ON benchmark_runs TO anon, authenticated;
GRANT SELECT, INSERT ON run_results TO anon, authenticated;
GRANT SELECT, INSERT, DELETE ON probe_logs TO anon, authenticated;

-- Single-tenant demo: data is intentionally shared, no user ownership applies.
DROP POLICY IF EXISTS "attack_patterns_select" ON attack_patterns;
CREATE POLICY "attack_patterns_select" ON attack_patterns FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "attack_patterns_insert" ON attack_patterns;
CREATE POLICY "attack_patterns_insert" ON attack_patterns FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "benchmark_runs_select" ON benchmark_runs;
CREATE POLICY "benchmark_runs_select" ON benchmark_runs FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "benchmark_runs_insert" ON benchmark_runs;
CREATE POLICY "benchmark_runs_insert" ON benchmark_runs FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "run_results_select" ON run_results;
CREATE POLICY "run_results_select" ON run_results FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "run_results_insert" ON run_results;
CREATE POLICY "run_results_insert" ON run_results FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "probe_logs_select" ON probe_logs;
CREATE POLICY "probe_logs_select" ON probe_logs FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "probe_logs_insert" ON probe_logs;
CREATE POLICY "probe_logs_insert" ON probe_logs FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "probe_logs_delete" ON probe_logs;
CREATE POLICY "probe_logs_delete" ON probe_logs FOR DELETE TO anon, authenticated USING (true);
