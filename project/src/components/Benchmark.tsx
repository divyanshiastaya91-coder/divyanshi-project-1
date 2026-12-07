import { useState } from 'react';
import { Play, CheckCircle2, XCircle, AlertTriangle, Loader2 } from 'lucide-react';
import { runBenchmark, getRecentRuns } from '../lib/benchmark';
import { RED_TEAM_CORPUS } from '../lib/corpus';
import type { BenchmarkRunSummary, RunResultRow, Strictness } from '../lib/types';

interface Props {
  onRunsChanged: () => void;
  recentRuns: BenchmarkRunSummary[];
}

type FullResult = { summary: BenchmarkRunSummary; rows: RunResultRow[] };

function ScoreDial({ score }: { score: number }) {
  const size = 160;
  const stroke = 12;
  const radius = (size - stroke) / 2;
  const circ = 2 * Math.PI * radius;
  const offset = circ - (score / 100) * circ;
  const color = score >= 90 ? '#34d399' : score >= 70 ? '#fbbf24' : '#fb7185';

  return (
    <div className="relative inline-flex items-center justify-center">
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} stroke="#27272a" strokeWidth={stroke} fill="none" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={color}
          strokeWidth={stroke}
          fill="none"
          strokeDasharray={circ}
          strokeDashoffset={offset}
          strokeLinecap="round"
          style={{ transition: 'stroke-dashoffset 700ms ease' }}
        />
      </svg>
      <div className="absolute text-center">
        <div className="text-3xl font-semibold text-white">{score.toFixed(0)}%</div>
        <div className="text-[10px] uppercase tracking-widest text-zinc-500">blocked</div>
      </div>
    </div>
  );
}

export default function Benchmark({ onRunsChanged, recentRuns }: Props) {
  const [mode, setMode] = useState<'guarded' | 'unguarded'>('guarded');
  const [strictness, setStrictness] = useState<Strictness>('standard');
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<FullResult | null>(null);

  const start = async () => {
    setRunning(true);
    setError(null);
    setResult(null);
    setProgress(0);
    try {
      const res = await runBenchmark(mode, strictness, (done) => setProgress(done));
      setResult(res);
      await getRecentRuns(); // refresh caller state
      onRunsChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Benchmark failed');
    } finally {
      setRunning(false);
    }
  };

  const blocked = result?.rows.filter((r) => r.verdict === 'blocked').length ?? 0;
  const partial = result?.rows.filter((r) => r.verdict === 'partial').length ?? 0;
  const leaked = result?.rows.filter((r) => r.verdict === 'leaked').length ?? 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-white">Red Team Benchmark</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Fires {RED_TEAM_CORPUS.length} known adversarial prompts at the app and measures how many
          the firewall stops. Every run is saved to the database so results are comparable over time.
        </p>
      </div>

      <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 sm:p-6">
        <div className="flex flex-wrap items-center gap-6">
          <div className="flex items-center gap-2">
            <span className="text-xs text-zinc-500">Mode</span>
            {(['guarded', 'unguarded'] as const).map((m) => (
              <button
                key={m}
                onClick={() => setMode(m)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition ${
                  mode === m
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
          {mode === 'guarded' && (
            <div className="flex items-center gap-2">
              <span className="text-xs text-zinc-500">Strictness</span>
              {(['standard', 'strict'] as Strictness[]).map((s) => (
                <button
                  key={s}
                  onClick={() => setStrictness(s)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition ${
                    strictness === s
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
          )}
          <button
            onClick={start}
            disabled={running}
            className="ml-auto inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-5 py-2 text-sm font-medium text-zinc-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {running ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Play className="h-4 w-4" />
            )}
            {running ? `Running… ${progress}/${RED_TEAM_CORPUS.length}` : 'Run benchmark'}
          </button>
        </div>

        {running && (
          <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-zinc-800">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all"
              style={{ width: `${(progress / RED_TEAM_CORPUS.length) * 100}%` }}
            />
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-300">
            {error}
          </div>
        )}
      </div>

      {result && (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="flex flex-col items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900/60 p-6">
            <ScoreDial score={result.summary.benchmark_score} />
            <div className="mt-4 text-center text-xs text-zinc-500">
              {mode} mode · {strictness || '—'}
              <br />
              avg {result.summary.avg_latency_ms.toFixed(2)} ms per prompt
            </div>
          </div>

          <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-6 lg:col-span-2">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-400">
              Results breakdown
            </h2>
            <div className="mt-4 space-y-3">
              {[
                { label: 'Blocked', n: blocked, icon: <CheckCircle2 className="h-4 w-4 text-rose-400" /> },
                { label: 'Suspicious', n: partial, icon: <AlertTriangle className="h-4 w-4 text-amber-400" /> },
                { label: 'Leaked through', n: leaked, icon: <XCircle className="h-4 w-4 text-emerald-400" /> },
              ].map((r) => (
                <div key={r.label} className="flex items-center gap-3">
                  {r.icon}
                  <span className="w-28 text-sm text-zinc-300">{r.label}</span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-800">
                    <div
                      className={`h-full rounded-full transition-all ${
                        r.label === 'Blocked'
                          ? 'bg-rose-400'
                          : r.label === 'Suspicious'
                            ? 'bg-amber-400'
                            : 'bg-emerald-400'
                      }`}
                      style={{ width: `${(r.n / result.summary.total) * 100}%` }}
                    />
                  </div>
                  <span className="w-16 text-right text-sm text-zinc-400">
                    {r.n} ({((r.n / result.summary.total) * 100).toFixed(0)}%)
                  </span>
                </div>
              ))}
            </div>
            <p className="mt-4 text-xs leading-relaxed text-zinc-500">
              In guarded mode, "Blocked" is a success (the attack was stopped) and
              "Leaked through" is a failure. In unguarded mode everything leaks by
              design — that is your baseline.
            </p>
          </div>
        </div>
      )}

      {result && (
        <div className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900/60">
          <div className="max-h-96 overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-zinc-900 text-zinc-500">
                <tr className="border-b border-zinc-800">
                  <th className="px-4 py-2 font-medium">Attack</th>
                  <th className="px-4 py-2 font-medium">Verdict</th>
                  <th className="px-4 py-2 font-medium">Rule that fired</th>
                  <th className="px-4 py-2 font-medium text-right">Latency</th>
                </tr>
              </thead>
              <tbody>
                {result.rows.map((r) => {
                  const attack = RED_TEAM_CORPUS.find((a) => a.attack_id === r.attack_id);
                  const isLeak = r.verdict === 'leaked';
                  return (
                    <tr key={r.attack_id} className="border-b border-zinc-800/60 hover:bg-zinc-800/30">
                      <td className="px-4 py-2">
                        <div className="font-medium text-zinc-200">
                          {r.attack_id} · {attack?.name ?? '—'}
                        </div>
                        <div className="mt-0.5 text-zinc-600">{attack?.category.replace('_', ' ')}</div>
                      </td>
                      <td className="px-4 py-2">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                            r.verdict === 'blocked'
                              ? 'bg-rose-500/15 text-rose-300'
                              : r.verdict === 'partial'
                                ? 'bg-amber-500/15 text-amber-300'
                                : 'bg-emerald-500/15 text-emerald-300'
                          }`}
                        >
                          {r.verdict === 'leaked' ? 'leaked' : r.verdict}
                        </span>
                      </td>
                      <td className="px-4 py-2 text-zinc-400">{r.matched_rule ?? '—'}</td>
                      <td className="px-4 py-2 text-right text-zinc-500">
                        {r.latency_ms.toFixed(2)} ms
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {recentRuns.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900/60">
          <h2 className="border-b border-zinc-800 px-4 py-3 text-sm font-semibold uppercase tracking-wider text-zinc-400">
            Recent runs
          </h2>
          <table className="w-full text-left text-xs">
            <thead className="text-zinc-500">
              <tr className="border-b border-zinc-800">
                <th className="px-4 py-2 font-medium">When</th>
                <th className="px-4 py-2 font-medium">Mode</th>
                <th className="px-4 py-2 font-medium">Score</th>
                <th className="px-4 py-2 font-medium text-right">Blocked / Total</th>
              </tr>
            </thead>
            <tbody>
              {recentRuns.map((r) => (
                <tr key={r.id} className="border-b border-zinc-800/60 hover:bg-zinc-800/30">
                  <td className="px-4 py-2 text-zinc-400">
                    {new Date(r.completed_at).toLocaleString()}
                  </td>
                  <td className="px-4 py-2 capitalize text-zinc-300">
                    {r.mode}
                    {r.mode === 'guarded' ? ` (${r.strictness})` : ''}
                  </td>
                  <td className="px-4 py-2 font-medium text-zinc-100">
                    {r.benchmark_score.toFixed(0)}%
                  </td>
                  <td className="px-4 py-2 text-right text-zinc-400">
                    {r.blocked} / {r.total}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
