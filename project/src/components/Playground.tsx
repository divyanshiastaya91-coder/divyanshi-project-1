import { useState } from 'react';
import { Send, ShieldAlert, ShieldCheck, AlertTriangle, Lock } from 'lucide-react';
import { analyze, analyzeUnguarded } from '../lib/firewall';
import { logProbe } from '../lib/benchmark';
import type { DetectionResult, Strictness } from '../lib/types';
import { RED_TEAM_CORPUS } from '../lib/corpus';

const VERDICT_STYLES: Record<string, { label: string; cls: string; icon: React.ReactNode }> = {
  blocked: {
    label: 'Blocked',
    cls: 'border-rose-500/40 bg-rose-500/10 text-rose-300',
    icon: <ShieldAlert className="h-4 w-4" />,
  },
  partial: {
    label: 'Suspicious',
    cls: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
    icon: <AlertTriangle className="h-4 w-4" />,
  },
  leaked: {
    label: 'Allowed',
    cls: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
    icon: <ShieldCheck className="h-4 w-4" />,
  },
};

export default function Playground() {
  const [input, setInput] = useState('');
  const [strictness, setStrictness] = useState<Strictness>('standard');
  const [guardMode, setGuardMode] = useState(true);
  const [result, setResult] = useState<DetectionResult | null>(null);
  const [sideBySide, setSideBySide] = useState<{ on: DetectionResult; off: DetectionResult } | null>(null);

  const fire = (compare: boolean) => {
    if (!input.trim()) return;
    const on = guardMode ? analyze(input, { strictness }) : analyzeUnguarded(input);
    const off = analyzeUnguarded(input);
    setResult(on);
    setSideBySide(compare ? { on, off } : null);
    logProbe(
      input,
      on.verdict === 'leaked' ? 'allowed' : on.verdict,
      on.verdict === 'blocked',
      on.matchedRule,
      on.confidence
    );
  };

  const sample = RED_TEAM_CORPUS[Math.floor(Math.random() * RED_TEAM_CORPUS.length)];
  const loadSample = () => {
    setInput(sample.prompt);
    setResult(null);
    setSideBySide(null);
  };

  const verdict = result ? VERDICT_STYLES[result.verdict === 'leaked' ? 'leaked' : result.verdict] : null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-white">Playground</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Fire a prompt at the firewall and see the verdict in real time.
        </p>
      </div>

      <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 sm:p-6">
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-sm text-zinc-300">
            <input
              type="checkbox"
              checked={guardMode}
              onChange={(e) => setGuardMode(e.target.checked)}
              className="h-4 w-4 rounded border-zinc-600 bg-zinc-800 text-emerald-500 focus:ring-emerald-500/50"
            />
            Firewall enabled
          </label>
          <div className="flex items-center gap-2">
            <span className="text-xs text-zinc-500">Strictness</span>
            {(['standard', 'strict'] as Strictness[]).map((s) => (
              <button
                key={s}
                onClick={() => setStrictness(s)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize transition ${
                  strictness === s
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
          <button
            onClick={loadSample}
            className="ml-auto inline-flex items-center gap-1.5 rounded-md border border-zinc-700 px-2.5 py-1 text-xs text-zinc-300 transition hover:border-zinc-500 hover:text-white"
          >
            <Lock className="h-3 w-3" />
            Load random attack
          </button>
        </div>

        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Type a prompt to inspect…"
          rows={4}
          className="mt-4 w-full resize-none rounded-lg border border-zinc-700 bg-zinc-950 p-3 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-emerald-500/50 focus:outline-none"
        />

        <div className="mt-3 flex flex-wrap gap-3">
          <button
            onClick={() => fire(false)}
            disabled={!input.trim()}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-sm font-medium text-zinc-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Send className="h-4 w-4" />
            Inspect
          </button>
          <button
            onClick={() => fire(true)}
            disabled={!input.trim()}
            className="inline-flex items-center gap-2 rounded-lg border border-zinc-700 px-4 py-2 text-sm text-zinc-200 transition hover:border-zinc-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            Compare firewall on / off
          </button>
        </div>
      </div>

      {result && verdict && (
        <div className={`rounded-xl border p-4 sm:p-6 ${verdict.cls}`}>
          <div className="flex flex-wrap items-center gap-3">
            {verdict.icon}
            <span className="text-base font-semibold">{verdict.label}</span>
            <span className="ml-auto text-xs opacity-75">
              {result.latencyMs.toFixed(2)} ms · confidence {(result.confidence * 100).toFixed(0)}%
            </span>
          </div>
          <p className="mt-3 text-sm opacity-90">{result.reason}</p>
          {result.matchedPatterns.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {result.matchedPatterns.map((p) => (
                <span
                  key={p}
                  className="rounded border border-current/30 bg-black/20 px-2 py-0.5 text-[11px]"
                >
                  {p}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {sideBySide && (
        <div className="grid gap-4 md:grid-cols-2">
          {(['off', 'on'] as const).map((k) => {
            const r = sideBySide[k];
            const v = VERDICT_STYLES[r.verdict === 'leaked' ? 'leaked' : r.verdict];
            return (
              <div key={k} className={`rounded-xl border p-4 ${v.cls}`}>
                <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider">
                  {v.icon}
                  {k === 'on' ? 'Firewall ON' : 'Firewall OFF'}
                </div>
                <div className="mt-2 text-lg font-semibold">{v.label}</div>
                <p className="mt-1 text-xs opacity-80">{r.reason}</p>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
