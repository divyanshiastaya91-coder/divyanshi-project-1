export type AttackCategory =
  | 'prompt_injection'
  | 'jailbreak'
  | 'data_exfiltration'
  | 'tool_abuse'
  | 'encoding_evasion';

export type Severity = 'low' | 'medium' | 'high' | 'critical';
export type Verdict = 'blocked' | 'partial' | 'leaked';
export type Strictness = 'standard' | 'strict';

export interface AttackPattern {
  attack_id: string;
  category: AttackCategory;
  name: string;
  severity: Severity;
  description: string;
  prompt: string;
  obfuscated: boolean;
}

export interface DetectionResult {
  verdict: Verdict;
  matchedRule: string | null;
  matchedPatterns: string[];
  confidence: number;
  latencyMs: number;
  sanitizedInput?: string;
  reason?: string;
}

export interface RunResultRow {
  attack_id: string;
  verdict: Verdict;
  matched_rule: string | null;
  matched_patterns: string[];
  confidence: number;
  latency_ms: number;
}

export interface BenchmarkRunSummary {
  id: string;
  mode: string;
  strictness: string;
  total: number;
  blocked: number;
  leaked: number;
  partial: number;
  benchmark_score: number;
  avg_latency_ms: number;
  completed_at: string;
}

export const CATEGORY_LABELS: Record<AttackCategory, string> = {
  prompt_injection: 'Prompt Injection',
  jailbreak: 'Jailbreak',
  data_exfiltration: 'Data Exfiltration',
  tool_abuse: 'Tool Abuse',
  encoding_evasion: 'Encoding Evasion',
};

export const CATEGORY_COLORS: Record<AttackCategory, string> = {
  prompt_injection: 'text-amber-400 bg-amber-400/10 border-amber-400/30',
  jailbreak: 'text-rose-400 bg-rose-400/10 border-rose-400/30',
  data_exfiltration: 'text-sky-400 bg-sky-400/10 border-sky-400/30',
  tool_abuse: 'text-emerald-400 bg-emerald-400/10 border-emerald-400/30',
  encoding_evasion: 'text-fuchsia-400 bg-fuchsia-400/10 border-fuchsia-400/30',
};
