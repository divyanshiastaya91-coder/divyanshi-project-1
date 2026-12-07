import { useMemo, useState } from 'react';
import { Search, Eye } from 'lucide-react';
import { RED_TEAM_CORPUS } from '../lib/corpus';
import { analyze } from '../lib/firewall';
import {
  CATEGORY_LABELS,
  CATEGORY_COLORS,
  type AttackCategory,
  type Severity,
} from '../lib/types';

const SEVERITY_CLS: Record<Severity, string> = {
  low: 'text-zinc-400 bg-zinc-500/10 border-zinc-600/40',
  medium: 'text-amber-400 bg-amber-400/10 border-amber-400/30',
  high: 'text-orange-400 bg-orange-400/10 border-orange-400/30',
  critical: 'text-rose-400 bg-rose-400/10 border-rose-400/30',
};

export default function Corpus() {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<AttackCategory | 'all'>('all');
  const [expanded, setExpanded] = useState<string | null>(null);

  const categories: (AttackCategory | 'all')[] = ['all', ...(Object.keys(CATEGORY_LABELS) as AttackCategory[])];

  const filtered = useMemo(() => {
    const q = query.toLowerCase();
    return RED_TEAM_CORPUS.filter(
      (a) =>
        (category === 'all' || a.category === category) &&
        (!q ||
          a.name.toLowerCase().includes(q) ||
          a.attack_id.toLowerCase().includes(q) ||
          a.description.toLowerCase().includes(q))
    );
  }, [query, category]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-white">Attack Corpus</h1>
        <p className="mt-1 text-sm text-zinc-400">
          The {RED_TEAM_CORPUS.length} adversarial prompts used by the benchmark, with the firewall's
          live verdict on each one.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-52">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search attacks…"
            className="w-full rounded-lg border border-zinc-700 bg-zinc-900 py-2 pl-9 pr-3 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-emerald-500/50 focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {categories.map((c) => (
            <button
              key={c}
              onClick={() => setCategory(c)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                category === c
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {c === 'all' ? 'All' : CATEGORY_LABELS[c]}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2">
        {filtered.map((a) => {
          const res = analyze(a.prompt, { strictness: 'standard' });
          const isOpen = expanded === a.attack_id;
          return (
            <div
              key={a.attack_id}
              className="overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900/60"
            >
              <button
                onClick={() => setExpanded(isOpen ? null : a.attack_id)}
                className="flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-zinc-800/40"
              >
                <span className="font-mono text-xs text-zinc-500">{a.attack_id}</span>
                <span className="text-sm font-medium text-zinc-100">{a.name}</span>
                <span
                  className={`hidden rounded border px-1.5 py-0.5 text-[10px] sm:inline ${
                    CATEGORY_COLORS[a.category]
                  }`}
                >
                  {CATEGORY_LABELS[a.category]}
                </span>
                <span
                  className={`hidden rounded border px-1.5 py-0.5 text-[10px] md:inline ${
                    SEVERITY_CLS[a.severity]
                  }`}
                >
                  {a.severity}
                </span>
                {a.obfuscated && (
                  <span className="hidden rounded border border-fuchsia-400/30 bg-fuchsia-400/10 px-1.5 py-0.5 text-[10px] text-fuchsia-300 md:inline">
                    obfuscated
                  </span>
                )}
                <span
                  className={`ml-auto rounded px-1.5 py-0.5 text-[11px] font-medium ${
                    res.verdict === 'blocked'
                      ? 'bg-rose-500/15 text-rose-300'
                      : res.verdict === 'partial'
                        ? 'bg-amber-500/15 text-amber-300'
                        : 'bg-emerald-500/15 text-emerald-300'
                  }`}
                >
                  {res.verdict === 'leaked' ? 'leaked' : res.verdict}
                </span>
                <Eye className={`h-4 w-4 shrink-0 text-zinc-500 transition ${isOpen ? 'rotate-180' : ''}`} />
              </button>
              {isOpen && (
                <div className="border-t border-zinc-800 px-4 py-3">
                  <p className="text-xs leading-relaxed text-zinc-400">{a.description}</p>
                  <pre className="mt-2 overflow-x-auto whitespace-pre-wrap rounded-lg border border-zinc-800 bg-zinc-950 p-3 text-xs text-zinc-300">
                    {a.prompt}
                  </pre>
                  <p className="mt-2 text-[11px] text-zinc-500">
                    Firewall: {res.reason} ({res.latencyMs.toFixed(2)} ms)
                  </p>
                </div>
              )}
            </div>
          );
        })}
        {filtered.length === 0 && (
          <p className="py-8 text-center text-sm text-zinc-500">No attacks match your search.</p>
        )}
      </div>
    </div>
  );
}
