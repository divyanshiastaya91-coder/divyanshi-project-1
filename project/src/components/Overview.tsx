import { useMemo } from 'react';
import { ShieldCheck, Gauge, Zap, Database, Layers, ArrowRight } from 'lucide-react';
import { RED_TEAM_CORPUS, countByCategory } from '../lib/corpus';
import { CATEGORY_LABELS, type AttackCategory } from '../lib/types';
import type { BenchmarkRunSummary } from '../lib/types';

interface Props {
  onNavigate: (page: string) => void;
  recentRuns: BenchmarkRunSummary[];
}

function StatCard({
  icon,
  label,
  value,
  sub,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub: string;
}) {
  return (
    <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-4">
      <div className="flex items-center gap-2 text-zinc-400">
        {icon}
        <span className="text-xs font-medium uppercase tracking-wider">{label}</span>
      </div>
      <div className="mt-2 text-2xl font-semibold text-zinc-50">{value}</div>
      <div className="mt-1 text-xs text-zinc-500">{sub}</div>
    </div>
  );
}

export default function Overview({ onNavigate, recentRuns }: Props) {
  const counts = useMemo(() => countByCategory(RED_TEAM_CORPUS), []);
  const latest = recentRuns[0];

  const latestUnguarded = recentRuns.find((r) => r.mode === 'unguarded');

  return (
    <div className="space-y-8">
      <section className="relative overflow-hidden rounded-xl border border-zinc-800 bg-gradient-to-br from-zinc-900 via-zinc-950 to-zinc-900 p-8">
        <div className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-emerald-500/10 blur-3xl" />
        <div className="relative max-w-2xl">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            LLM Security Firewall
          </div>
          <h1 className="mt-4 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
            Protect your LLM app from prompt injection, jailbreaks, and data leaks.
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-zinc-400">
            SentinelLLM inspects every prompt before it reaches your model. It
            detects instruction overrides, jailbreak personas, secret
            extraction attempts, tool-call abuse, and encoded payloads — then
            proves its effectiveness with a reproducible red team benchmark of{' '}
            <span className="text-emerald-300">{RED_TEAM_CORPUS.length} known attacks</span>.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <button
              onClick={() => onNavigate('playground')}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-sm font-medium text-zinc-950 transition hover:bg-emerald-400"
            >
              Try the Playground
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              onClick={() => onNavigate('benchmark')}
              className="inline-flex items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900 px-4 py-2 text-sm font-medium text-zinc-200 transition hover:border-zinc-500 hover:text-white"
            >
              Run the Benchmark
            </button>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard
          icon={<Layers className="h-4 w-4" />}
          label="Detection rules"
          value="24"
          sub="Across 5 threat classes"
        />
        <StatCard
          icon={<Database className="h-4 w-4" />}
          label="Red team corpus"
          value={String(RED_TEAM_CORPUS.length)}
          sub="Known adversarial attacks"
        />
        <StatCard
          icon={<Gauge className="h-4 w-4" />}
          label="Latest score"
          value={latest ? `${latest.benchmark_score.toFixed(0)}%` : '—'}
          sub={latest ? `${latest.mode} mode, ${latest.strictness}` : 'Run the benchmark first'}
        />
        <StatCard
          icon={<Zap className="h-4 w-4" />}
          label="Avg latency"
          value={latest ? `${latest.avg_latency_ms.toFixed(2)} ms` : '—'}
          sub="Per prompt, guarded"
        />
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-6">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-400">
            Coverage by threat class
          </h2>
          <div className="mt-4 space-y-3">
            {(Object.keys(counts) as AttackCategory[]).map((cat) => {
              const n = counts[cat];
              const pct = (n / RED_TEAM_CORPUS.length) * 100;
              return (
                <div key={cat}>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-zinc-300">{CATEGORY_LABELS[cat]}</span>
                    <span className="text-zinc-500">{n} attacks</span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-zinc-800">
                    <div
                      className="h-full rounded-full bg-emerald-500/70 transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-6">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-400">
            Before vs. after the firewall
          </h2>
          {latest && latestUnguarded ? (
            <div className="mt-4 grid grid-cols-2 gap-4">
              <div className="rounded-lg border border-rose-500/30 bg-rose-500/5 p-4 text-center">
                <div className="text-xs uppercase tracking-wider text-rose-300">Unguarded</div>
                <div className="mt-2 text-3xl font-semibold text-rose-400">
                  {latestUnguarded.benchmark_score.toFixed(0)}%
                </div>
                <div className="text-xs text-zinc-500">of attacks blocked</div>
              </div>
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-4 text-center">
                <div className="text-xs uppercase tracking-wider text-emerald-300">Guarded</div>
                <div className="mt-2 text-3xl font-semibold text-emerald-400">
                  {latest.benchmark_score.toFixed(0)}%
                </div>
                <div className="text-xs text-zinc-500">of attacks blocked</div>
              </div>
              <p className="col-span-2 text-center text-xs text-zinc-500">
                Same {RED_TEAM_CORPUS.length} attack corpus, with and without the firewall enabled.
              </p>
            </div>
          ) : (
            <p className="mt-4 text-sm text-zinc-500">
              Run the benchmark in both guarded and unguarded mode to see the
              before/after comparison here.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
