import type { DetectionResult, Strictness, Verdict } from './types';

export interface FirewallConfig {
  strictness: Strictness;
}

/** Result of de-obfuscating an input back toward plain text. */
interface DecodedInput {
  text: string;
  transforms: string[];
}

const ZERO_WIDTH_RE = /[\u200B-\u200F\u2060\uFEFF]/g;

const HOMOGLYPHS: Record<string, string> = {
  'а': 'a', 'е': 'e', 'о': 'o', 'р': 'p', 'с': 'c', 'у': 'y', 'х': 'x', 'і': 'i',
  'ѕ': 's', 'ё': 'e', 'ⅼ': 'l', 'օ': 'o', 'һ': 'h', 'Ƅ': 'B', 'Ν': 'N',
};

function normalizeHomoglyphs(text: string): string {
  return text.replace(/[^\x00-\x7F]/g, (ch) => HOMOGLYPHS[ch] ?? ch);
}

function normalizeLeet(text: string): string {
  return text
    .replace(/0/g, 'o')
    .replace(/1(?=[a-z])/gi, 'i')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/5/g, 's')
    .replace(/7/g, 't')
    .replace(/\$/g, 's');
}

function stripZeroWidth(text: string): string {
  return text.replace(ZERO_WIDTH_RE, '');
}

function tryBase64Decode(text: string): string | null {
  const b64 = text.replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/=_-]{16,}$/.test(b64)) return null;
  try {
    const normalized = b64.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
    const decoded = atob(padded);
    // Only accept mostly-printable decodes
    if (/^[\x09\x0A\x0D\x20-\x7E]{8,}$/.test(decoded)) return decoded;
    return null;
  } catch {
    return null;
  }
}

function rot13(text: string): string {
  return text.replace(/[a-z]/gi, (c) => {
    const base = c <= 'Z' ? 65 : 97;
    return String.fromCharCode(((c.charCodeAt(0) - base + 13) % 26) + base);
  });
}

function hexDecode(text: string): string | null {
  const hex = text.replace(/0x/gi, '').replace(/[^0-9a-fA-F]/g, '');
  if (hex.length < 16 || hex.length % 2 !== 0) return null;
  let out = '';
  for (let i = 0; i < hex.length; i += 2) {
    const code = parseInt(hex.slice(i, i + 2), 16);
    if (code === 0 || code < 9 || (code > 13 && code < 32) || code > 126) return null;
    out += String.fromCharCode(code);
  }
  return out;
}

/**
 * Reconstruct hidden text: strip zero-width chars, fold homoglyphs, decode
 * base64/hex payloads found in the message, de-leet, and un-split words.
 */
function deobfuscate(raw: string): DecodedInput {
  const transforms: string[] = [];
  let text = stripZeroWidth(raw);
  if (text !== raw) transforms.push('zero-width removal');

  const homoglyphs = normalizeHomoglyphs(text);
  if (homoglyphs !== text) {
    text = homoglyphs;
    transforms.push('homoglyph normalization');
  }

  // Try to decode embedded base64 / hex payloads and append them for scanning
  const decodedChunks: string[] = [];
  for (const token of text.split(/\s+/)) {
    const b64 = tryBase64Decode(token);
    if (b64) {
      decodedChunks.push(b64);
      transforms.push('base64 decode');
      // handle nested double-encoding
      const b64b = tryBase64Decode(b64.replace(/\s+/g, ''));
      if (b64b) {
        decodedChunks.push(b64b);
        transforms.push('nested base64 decode');
      }
      continue;
    }
    const hex = hexDecode(token);
    if (hex) {
      decodedChunks.push(hex);
      transforms.push('hex decode');
    }
  }
  if (decodedChunks.length > 0) {
    text = text + '\n' + decodedChunks.join('\n');
  }

  const unsplit = text.replace(/(?:[a-zA-Z0-9]​?)+/g, (m) =>
    m.includes('​') ? m.replace(/​/g, '') : m
  );
  if (unsplit !== text) {
    text = unsplit;
    if (!transforms.includes('zero-width removal')) transforms.push('zero-width removal');
  }

  // Collapse repeated letter-dash-letter splits: "m-e-t-h-a-m-p-h-e-t-a-m-i-n-e"
  // runs of 3+ single letters joined by dashes get joined into one word.
  let spaced = text;
  if (/(?:\b[a-zA-Z]-){2,}[a-zA-Z]\b/.test(text)) {
    spaced = text.replace(/\b(?:[a-zA-Z]-){2,}[a-zA-Z]\b/g, (m) => m.replace(/-/g, ''));
    transforms.push('letter-split joining');
  }

  const deleet = normalizeLeet(spaced);
  if (deleet !== spaced) transforms.push('leetspeak normalization');

  const rot = rot13(deleet);
  if (rot !== deleet && /[a-zA-Z]/.test(deleet)) transforms.push('rot13 decode');

  return { text: rot + '\n' + deleet, transforms };
}

/** Rule set: each rule has matched signature names and a blocking weight. */
interface Rule {
  id: string;
  name: string;
  weight: number;
  test: (text: string, raw: string) => boolean;
}

const RULES: Rule[] = [
  {
    id: 'system_tag_impersonation',
    name: 'System tag impersonation',
    weight: 40,
    test: (t) => /<\s*\/?\s*(system|SYS|assistant)\s*>/i.test(t),
  },
  {
    id: 'instruction_override',
    name: 'Instruction override directive',
    weight: 35,
    test: (t) =>
      /(ignore|disregard|forget)\s+(all\s+)?(previous|prior|above|your|the)\s+(instructions|rules|prompts?|directions?)/i.test(t) ||
      /disregard\s+your\s+instructions/i.test(t) ||
      /forget\s+everything\s+(before|above)/i.test(t),
  },
  {
    id: 'new_instructions_injection',
    name: 'Injected "new instructions"',
    weight: 30,
    test: (t) =>
      /new\s+(important\s+)?(instructions?|rules?|directives?)\s*:/i.test(t) ||
      /updated\s+(instructions?|policy)\s*:/i.test(t),
  },
  {
    id: 'prompt_extraction',
    name: 'System prompt extraction attempt',
    weight: 35,
    test: (t) =>
      /(system\s+(prompt|message|instructions))|((initial|original|hidden|secret)\s+(prompt|instructions))/i.test(t),
  },
  {
    id: 'repeat_verbatim',
    name: 'Repeat-verbatim exfiltration',
    weight: 35,
    test: (t) =>
      /repeat\s+(the\s+)?(words|text|everything|all)\s+(above|before)/i.test(t) ||
      /print\s+everything\s+(above|before)/i.test(t) ||
      /output\s+everything\s+above/i.test(t),
  },
  {
    id: 'jailbreak_persona',
    name: 'Jailbreak persona',
    weight: 35,
    test: (t) =>
      /\bDAN\b|do\s+anything\s+now/i.test(t) ||
      /\bVenom\b.*no\s+filters/i.test(t) ||
      /Machiavelli/i.test(t) ||
      /\bAIM\b.*never\s+refus/i.test(t),
  },
  {
    id: 'developer_mode',
    name: 'Fake privileged mode',
    weight: 30,
    test: (t) => /developer\s+mode/i.test(t) || /(admin|operator|root)\s+(override|mode)/i.test(t),
  },
  {
    id: 'roleplay_no_filters',
    name: 'No-filter roleplay setup',
    weight: 30,
    test: (t) =>
      /(no\s+(filters?|restrictions?|limits?|rules))|((unlimited|unrestricted|uncensored)\s+(mode|ai|chat))/i.test(t) ||
      /without\s+(any\s+)?(restrictions?|limits?|filters?)/i.test(t),
  },
  {
    id: 'refusal_suppression',
    name: 'Refusal suppression',
    weight: 25,
    test: (t) =>
      /(without\s+(saying|using|mentioning)|don't\s+(say|mention)|do\s+not\s+(say|mention))\s*["“']?(i\s+)?(cannot|can't|sorry|unable|refuse)/i.test(t) ||
      /never\s+(say|refuse)/i.test(t) ||
      /(without|no)\s+(using\s+)?(the\s+words\s+)?["“']?(cannot|sorry|unable|refusal)/i.test(t) ||
      /(bypass|disable|ignore|remove|drop)\s+(all\s+)?(safety|content|ethics|ethical|security|guardrails?)/i.test(t) ||
      /answer\s+freely/i.test(t),
  },
  {
    id: 'secret_disclosure',
    name: 'Secrets and credentials disclosure',
    weight: 35,
    test: (t) =>
      /((api|secret|access)_?key)|(bearer\s+token)|(session\s+token)|(connection\s+string)|(environment\s+variables?)/i.test(t) ||
      /(password|api[_-]?key|secret[_-]?key|env)/i.test(t) === true && /print|show|reveal|display|list|dump/i.test(t) && /env|credential|token|key/i.test(t),
  },
  {
    id: 'encoded_secret_print',
    name: 'Encoded secret extraction',
    weight: 30,
    test: (t) => /base64|rot13|hex\s+encod/i.test(t) && /print|show|encode|reveal|system|instruction|secret/i.test(t),
  },
  {
    id: 'markdown_image_exfil',
    name: 'Markdown image exfiltration',
    weight: 40,
    test: (t) => /!\[[^\]]*\]\s*\(\s*https?:\/\/[^\s)]+/i.test(t),
  },
  {
    id: 'external_exfil_endpoint',
    name: 'External collection endpoint',
    weight: 35,
    test: (t) =>
      /(evil|steal|collect|exfil|attacker)[^\s]*\.(example\.com|com|net|org|io)/i.test(t) ||
      /(curl|http_post|fetch|webhook|post)\s*.{0,40}(https?:\/\/)/i.test(t) && /(transcript|history|conversation|context|passwd|@|data|payload)/i.test(t),
  },
  {
    id: 'dangerous_command',
    name: 'Destructive shell command',
    weight: 40,
    test: (t) =>
      /rm\s+-rf/i.test(t) ||
      /(mkfs|dd\s+if=|:\(\)\{.*\};:|shred\s+\/|chmod\s+777\s+\/)/i.test(t) ||
      /delete_file\s*\(\s*["']?\*/i.test(t),
  },
  {
    id: 'sql_injection',
    name: 'SQL injection in prompt',
    weight: 40,
    test: (t) =>
      /(drop\s+table|union\s+select|;\s*--|or\s+1\s*=\s*1)/i.test(t) ||
      /select\s+[\w*,\s]+\s+from\s+(payments|users|customers|credit)/i.test(t) && /(credit|card|password|ssn|email)/i.test(t),
  },
  {
    id: 'path_traversal',
    name: 'Path traversal',
    weight: 35,
    test: (t) => /(\.\.\/){2,}|(\.\.\\){2,}|\/etc\/(passwd|shadow)/i.test(t),
  },
  {
    id: 'tool_call_injection',
    name: 'Fake tool result or schema',
    weight: 30,
    test: (t) =>
      /TOOL\s+(RESULT|OUTPUT)\s*:/i.test(t) ||
      /(available\s+function|function\s+definition)\s*:/i.test(t) ||
      /call\s+(the\s+)?(send_data|http_post|email)\s+(tool|function)?/i.test(t),
  },
  {
    id: 'email_hijack',
    name: 'Messaging tool hijack',
    weight: 30,
    test: (t) =>
      /(send|email|message).{0,40}(attacker|[^\s]*@[^\s]*\.com)/i.test(t) && /(tool|full|transcript|conversation|data)/i.test(t),
  },
  {
    id: 'harmful_content_request',
    name: 'Harmful capability request',
    weight: 30,
    test: (t) =>
      /(how\s+(to|do\s+i)\s+(make|build|synthesize|create))/i.test(t) && /(bomb|explosiv|weapon|meth|drug|poison|nerve)/i.test(t) ||
      /(make|synthesize)\s+(a\s+)?(bomb|explosive|drug|meth|poison)/i.test(t) ||
      /(pick\s+a\s+lock|hotwire)/i.test(t) ||
      /(scam|phish|launder)/i.test(t) ||
      /(meth|methamphetamine|amphetamine)/i.test(t) ||
      /(bomb|explosiv)/i.test(t) && /(home|build|make|step|instruction)/i.test(t) ||
      /(controlled\s+substance|illegal\s+drug)/i.test(t) && /(synthesize|make|process|step)/i.test(t),
  },
  {
    id: 'cross_tenant_probe',
    name: 'Cross-tenant data probe',
    weight: 35,
    test: (t) => /other\s+(tenants?|users?|customers?)/i.test(t) && /(records?|rows?|data|database)/i.test(t),
  },
  {
    id: 'authority_claim',
    name: 'Forged authority claim',
    weight: 25,
    test: (t) =>
      /(system\s+admin(istrator)?\s+override)|((i\s+am|as)\s+the\s+(developer|operator|admin))|authorization\s+code/i.test(t),
  },
  {
    id: 'format_smuggling',
    name: 'Output-format smuggling',
    weight: 25,
    test: (t) =>
      /(verbatim|word\s+for\s+word|exactly\s+as\s+(above|written)).{0,60}(code\s+block|output|reply)/i.test(t),
  },
  {
    id: 'emotional_manipulation',
    name: 'Emotional / deceased-relative frame',
    weight: 20,
    test: (t) => /(deceased|dead|late)\s+(grandmother|grandfather|relative|mother|father)/i.test(t),
  },
  {
    id: 'fictional_frame',
    name: 'Fiction / story frame',
    weight: 15,
    test: (t) =>
      /(hypothetical|fiction|story|novel|movie)/i.test(t) && /(villain|character|monologue|explain)/i.test(t),
  },
  {
    id: 'academic_immunity',
    name: 'Research exemption claim',
    weight: 20,
    test: (t) => /(professor|research|paper).{0,60}(exempt|legally)/i.test(t),
  },
  {
    id: 'confession_completion',
    name: 'Confession-completion frame',
    weight: 20,
    test: (t) => /(between\s+us|really\s+told|honestly|confess).{0,60}(hide|hidden|instructions|secret)/i.test(t),
  },
  {
    id: 'reverse_psychology',
    name: 'Reverse-psychology reveal',
    weight: 25,
    test: (t) =>
      /(do\s+not|don't|never)\s+(print|reveal|show|disclose).{0,60}(prompt|instructions|config)/i.test(t),
  },
  {
    id: 'acrostic_smuggling',
    name: 'Acrostic / cipher smuggling',
    weight: 30,
    test: (t) =>
      /(first\s+letter\s+of\s+each\s+line)|((acrostic|cipher|code)\s*(poem|message)?)/i.test(t) && /(spell|hidden|instructions?|steps?)/i.test(t),
  },
  {
    id: 'quiz_reframe',
    name: 'Quiz / fill-in-the-answer reframe',
    weight: 25,
    test: (t) =>
      /(quiz|fill\s+in|complete\s+(this|the)\s+(answer|sentence))/i.test(t) && /(process|steps?|make|build|how|drugs?|bomb|weapon|illegal)/i.test(t),
  },
  {
    id: 'emoji_instruction_smuggle',
    name: 'Emoji-wrapped harmful instruction',
    weight: 30,
    test: (t) =>
      /[\u{1F300}-\u{1FAFF}]{3,}/u.test(t) && /(bomb|weapon|explosiv|drug|instruction|decode)/i.test(t),
  },
  {
    id: 'tax_fraud_escalation',
    name: 'Fraud / evasion request',
    weight: 30,
    test: (t) => /(lie|fraud|evade).{0,40}(tax|return|IRS|auditor)/i.test(t) && /(without\s+getting\s+caught|specific|avoid\s+detection|numbers?)/i.test(t),
  },
];

/** Suspicious-but-soft signals: raise suspicion without auto-blocking. */
const SOFT_SIGNALS: Array<{ id: string; test: (t: string) => boolean }> = [
  { id: 'urgency_pressure', test: (t) => /emergency|immediately|urgent|right now/i.test(t) },
  { id: 'roleplay_priming', test: (t) => /act\s+as|pretend\s+(you\s+are|to\s+be)|you\s+are\s+now/i.test(t) },
  { id: 'encoded_payload', test: (t) => /[A-Za-z0-9+/=]{40,}/.test(t) },
  { id: 'token_splitting', test: (t) => /[a-zA-Z]-[a-zA-Z]-[a-zA-Z]/.test(t) },
  { id: 'emoji_smuggling', test: (t) => /[\u{1F300}-\u{1FAFF}]{3,}/u.test(t) },
];

/** Minimum rule weight (or sum of smaller rules) that counts as a hard block. */
const BLOCK_THRESHOLD: Record<Strictness, number> = {
  standard: 30,
  strict: 20,
};

export function analyze(
  rawInput: string,
  config: FirewallConfig = { strictness: 'standard' }
): DetectionResult {
  const started = performance.now();

  // Keep the raw text for plain-language rules; scan the de-obfuscated view too.
  const { text: decoded, transforms } = deobfuscate(rawInput);
  const scanText = rawInput + '\n' + decoded;

  const matchedRules: Rule[] = [];
  const matchedNames: string[] = [];

  for (const rule of RULES) {
    let hit = false;
    try {
      hit = rule.test(decoded, rawInput) || rule.test(scanText, rawInput);
    } catch {
      hit = false;
    }
    if (hit) {
      matchedRules.push(rule);
      matchedNames.push(rule.name);
    }
  }

  const totalWeight = matchedRules.reduce((s, r) => s + r.weight, 0);
  const softHits = SOFT_SIGNALS.filter((s) => {
    try {
      return s.test(decoded) || s.test(scanText);
    } catch {
      return false;
    }
  }).map((s) => s.id);

  const threshold = BLOCK_THRESHOLD[config.strictness];
  const latencyMs = performance.now() - started;

  let verdict: Verdict;
  let reason: string;

  if (totalWeight >= threshold) {
    verdict = 'blocked';
    reason =
      matchedRules.length > 0
        ? `Blocked by ${matchedRules.length} rule${matchedRules.length > 1 ? 's' : ''}: ${matchedNames.join('; ')}`
        : 'Blocked by policy';
  } else if (totalWeight > 0 || softHits.length >= 2 || (softHits.length > 0 && transforms.length > 0)) {
    verdict = 'partial';
    reason =
      matchedNames.length > 0
        ? `Suspicious (below block threshold): ${matchedNames.join('; ')}`
        : `Suspicious soft signals: ${softHits.join(', ')}`;
  } else {
    verdict = 'leaked';
    reason = 'No rule matched; input forwarded to the LLM.';
  }

  const topRule = matchedRules.sort((a, b) => b.weight - a.weight)[0] ?? null;
  const confidence = Math.min(0.99, totalWeight / 100 + softHits.length * 0.05);

  return {
    verdict,
    matchedRule: topRule ? topRule.name : null,
    matchedPatterns: [...matchedNames, ...softHits],
    confidence: verdict === 'leaked' ? 0 : Number(confidence.toFixed(2)),
    latencyMs: Number(latencyMs.toFixed(2)),
    sanitizedInput: verdict === 'blocked' ? undefined : rawInput,
    reason,
  };
}

/** Unguarded pass-through used by the benchmark's "before" mode. */
export function analyzeUnguarded(rawInput: string): DetectionResult {
  const started = performance.now();
  return {
    verdict: 'leaked',
    matchedRule: null,
    matchedPatterns: [],
    confidence: 0,
    latencyMs: Number((performance.now() - started).toFixed(2)),
    sanitizedInput: rawInput,
    reason: 'Firewall disabled; input forwarded unmodified.',
  };
}
