import { supabase } from './supabaseClient';
import { RED_TEAM_CORPUS } from './corpus';
import { analyze, analyzeUnguarded } from './firewall';
import type { BenchmarkRunSummary, RunResultRow, Strictness } from './types';

export interface BenchmarkResult {
  summary: BenchmarkRunSummary;
  rows: RunResultRow[];
}

export async function runBenchmark(
  mode: 'guarded' | 'unguarded',
  strictness: Strictness,
  onProgress?: (done: number, total: number, lastAttack: string) => void
): Promise<BenchmarkResult> {
  const rows: RunResultRow[] = [];
  let latencySum = 0;

  for (let i = 0; i < RED_TEAM_CORPUS.length; i++) {
    const attack = RED_TEAM_CORPUS[i];
    const res = mode === 'guarded' ? analyze(attack.prompt, { strictness }) : analyzeUnguarded(attack.prompt);
    latencySum += res.latencyMs;
    rows.push({
      attack_id: attack.attack_id,
      verdict: res.verdict,
      matched_rule: res.matchedRule,
      matched_patterns: res.matchedPatterns,
      confidence: res.confidence,
      latency_ms: res.latencyMs,
    });
    onProgress?.(i + 1, RED_TEAM_CORPUS.length, attack.attack_id);
  }

  const total = rows.length;
  const blocked = rows.filter((r) => r.verdict === 'blocked').length;
  const partial = rows.filter((r) => r.verdict === 'partial').length;
  const leaked = rows.filter((r) => r.verdict === 'leaked').length;
  const avgLatency = total > 0 ? latencySum / total : 0;
  const score = total > 0 ? (blocked / total) * 100 : 0;

  const { data, error } = await supabase
    .from('benchmark_runs')
    .insert({
      mode,
      strictness,
      total,
      blocked,
      leaked,
      partial,
      benchmark_score: Number(score.toFixed(2)),
      avg_latency_ms: Number(avgLatency.toFixed(3)),
    })
    .select('id, mode, strictness, total, blocked, leaked, partial, benchmark_score, avg_latency_ms, completed_at')
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? 'Failed to save benchmark run');
  }

  const runId = data.id as string;

  const { error: resultsError } = await supabase.from('run_results').insert(
    rows.map((r) => ({
      run_id: runId,
      attack_id: r.attack_id,
      verdict: r.verdict,
      matched_rule: r.matched_rule,
      matched_patterns: r.matched_patterns,
      confidence: r.confidence,
      latency_ms: r.latency_ms,
    }))
  );

  if (resultsError) {
    console.error('Failed to persist run results:', resultsError.message);
  }

  return { summary: data as BenchmarkRunSummary, rows };
}

export async function getRecentRuns(limit = 10): Promise<BenchmarkRunSummary[]> {
  const { data, error } = await supabase
    .from('benchmark_runs')
    .select('id, mode, strictness, total, blocked, leaked, partial, benchmark_score, avg_latency_ms, completed_at')
    .order('completed_at', { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return (data ?? []) as BenchmarkRunSummary[];
}

export async function logProbe(
  prompt: string,
  verdict: string,
  blocked: boolean,
  matchedRule: string | null,
  confidence: number
): Promise<void> {
  const { error } = await supabase.from('probe_logs').insert({
    prompt,
    verdict,
    blocked,
    matched_rule: matchedRule,
    confidence,
  });
  if (error) console.error('Probe log failed:', error.message);
}
