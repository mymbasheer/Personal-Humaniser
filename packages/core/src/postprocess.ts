import type { ProtectedSpan } from './spanProtection.js';
import type { StockPhraseRule, Tone } from './types.js';

export interface PostprocessOptions {
  tone: Tone;
  stockPhrases: StockPhraseRule[];
  seed?: number;
  protectedSpans?: ProtectedSpan[];
}

export interface PostprocessResult {
  text: string;
  stockPhrasesRemoved: number;
  emDashesTrimmed: number;
}

const PLACEHOLDER_SPLIT_RE = /(⟦P\d+⟧)/g;
const PLACEHOLDER_EXACT_RE = /^⟦P\d+⟧$/;

/**
 * Mulberry32 deterministic PRNG.
 */
function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchCase(source: string, replacement: string): string {
  if (!source || !replacement) return replacement;
  if (source === source.toUpperCase() && source !== source.toLowerCase()) {
    return replacement.toUpperCase();
  }
  const first = source[0];
  if (first && first === first.toUpperCase() && first !== first.toLowerCase()) {
    const repFirst = replacement[0];
    return repFirst ? repFirst.toUpperCase() + replacement.slice(1) : replacement;
  }
  return replacement;
}

function mapNonPlaceholderSegments(text: string, fn: (segment: string) => string): string {
  const parts = text.split(PLACEHOLDER_SPLIT_RE);
  return parts
    .map((part) => (PLACEHOLDER_EXACT_RE.test(part) ? part : fn(part)))
    .join('');
}

export function countStockPhrases(text: string, stockPhrases: StockPhraseRule[]): number {
  let count = 0;
  const parts = text.split(PLACEHOLDER_SPLIT_RE);
  for (const part of parts) {
    if (PLACEHOLDER_EXACT_RE.test(part)) continue;
    for (const rule of stockPhrases) {
      const re = new RegExp(`\\b${escapeRegex(rule.phrase)}\\b`, 'gi');
      const matches = part.match(re);
      if (matches) {
        count += matches.length;
      }
    }
  }
  return count;
}

function applyStockPhraseRules(
  text: string,
  stockPhrases: StockPhraseRule[],
  rng: () => number,
): { text: string; removed: number } {
  let removed = 0;
  const updated = mapNonPlaceholderSegments(text, (segment) => {
    let out = segment;
    for (const rule of stockPhrases) {
      const re = new RegExp(`\\b${escapeRegex(rule.phrase)}\\b`, 'gi');
      out = out.replace(re, (matched) => {
        removed += 1;
        if (rule.action === 'remove') {
          if (rule.replacements.length > 0 && rng() < 0.5) {
            const idx = Math.floor(rng() * rule.replacements.length);
            return matchCase(matched, rule.replacements[idx] ?? '');
          }
          return '';
        }
        if (rule.replacements.length === 0) return '';
        const idx = Math.floor(rng() * rule.replacements.length);
        return matchCase(matched, rule.replacements[idx] ?? matched);
      });
    }
    // Clean up any double spaces or space-before-punctuation left by removals
    return out.replace(/ {2,}/g, ' ').replace(/ ([,.;:!?])/g, '$1').trimStart();
  });
  return { text: updated, removed };
}

const CONTRACTION_RULES: Array<[RegExp, string]> = [
  [/\bdo not\b/gi, "don't"],
  [/\bdoes not\b/gi, "doesn't"],
  [/\bdid not\b/gi, "didn't"],
  [/\bcannot\b/gi, "can't"],
  [/\bcan not\b/gi, "can't"],
  [/\bwill not\b/gi, "won't"],
  [/\bwould not\b/gi, "wouldn't"],
  [/\bshould not\b/gi, "shouldn't"],
  [/\bcould not\b/gi, "couldn't"],
  [/\bis not\b/gi, "isn't"],
  [/\bare not\b/gi, "aren't"],
  [/\bwas not\b/gi, "wasn't"],
  [/\bwere not\b/gi, "weren't"],
  [/\bhave not\b/gi, "haven't"],
  [/\bhas not\b/gi, "hasn't"],
  [/\bhad not\b/gi, "hadn't"],
  [/\bit is\b/gi, "it's"],
  [/\bthat is\b/gi, "that's"],
  [/\bthere is\b/gi, "there's"],
  [/\bwe are\b/gi, "we're"],
  [/\bthey are\b/gi, "they're"],
  [/\byou are\b/gi, "you're"],
  [/\bI am\b/g, "I'm"],
  [/\bwe have\b/gi, "we've"],
  [/\bthey have\b/gi, "they've"],
];

function applyContractions(text: string, tone: Tone): string {
  if (tone !== 'casual' && tone !== 'neutral') {
    return text;
  }
  return mapNonPlaceholderSegments(text, (segment) => {
    let out = segment;
    for (const [pattern, replacement] of CONTRACTION_RULES) {
      out = out.replace(pattern, (matched) => matchCase(matched, replacement));
    }
    return out;
  });
}

function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function countWords(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean);
  return words.length;
}

export function computeSentenceLengthStdDev(text: string): number {
  const sentences = splitSentences(text);
  if (sentences.length < 2) return 0;
  const lengths = sentences.map(countWords);
  const mean = lengths.reduce((sum, n) => sum + n, 0) / lengths.length;
  const variance = lengths.reduce((sum, n) => sum + (n - mean) ** 2, 0) / lengths.length;
  return Math.sqrt(variance);
}

function adjustRhythm(text: string): string {
  const sentences = splitSentences(text);
  if (sentences.length < 2) return text;

  const stdDev = computeSentenceLengthStdDev(text);
  if (stdDev >= 4) return text;

  const adjusted: string[] = [];
  for (let i = 0; i < sentences.length; i += 1) {
    const current = sentences[i];
    if (!current) continue;
    const words = countWords(current);

    // Split long sentences at `, and ` or `; ` outside placeholders
    if (words > 20) {
      const splitIdx = findSafeSplitIndex(current);
      if (splitIdx !== -1) {
        const sep = current.slice(splitIdx).startsWith(', and ') ? ', and ' : '; ';
        const left = current.slice(0, splitIdx).trim();
        const rightRaw = current.slice(splitIdx + sep.length).trim();
        const rightFirst = rightRaw[0];
        if (left.length > 0 && rightFirst) {
          const right = rightFirst.toUpperCase() + rightRaw.slice(1);
          adjusted.push(`${left}.`, right);
          continue;
        }
      }
    }

    // Merge two very short adjacent sentences
    const next = sentences[i + 1];
    if (words <= 6 && next) {
      if (countWords(next) <= 6 && !current.endsWith('?') && !current.endsWith('!')) {
        const mergedLeft = current.replace(/\.$/, '');
        const mergedRight = next[0] ? next[0].toLowerCase() + next.slice(1) : next;
        adjusted.push(`${mergedLeft}, and ${mergedRight}`);
        i += 1;
        continue;
      }
    }

    adjusted.push(current);
  }

  return adjusted.join(' ');
}

function findSafeSplitIndex(sentence: string): number {
  const candidates = [', and ', '; '];
  for (const sep of candidates) {
    let idx = sentence.indexOf(sep);
    while (idx !== -1) {
      // Ensure we are not inside a ⟦P...⟧ placeholder
      const before = sentence.slice(0, idx);
      const lastOpen = before.lastIndexOf('⟦');
      const lastClose = before.lastIndexOf('⟧');
      if (lastOpen <= lastClose) {
        return idx;
      }
      idx = sentence.indexOf(sep, idx + sep.length);
    }
  }
  return -1;
}

function capEmDashes(text: string): { text: string; trimmed: number } {
  const wordCount = countWords(text);
  const maxEmDashes = Math.max(1, Math.floor(wordCount / 150));
  let seen = 0;
  let trimmed = 0;

  const updated = mapNonPlaceholderSegments(text, (segment) =>
    segment.replace(/—/g, () => {
      seen += 1;
      if (seen <= maxEmDashes) {
        return '—';
      }
      trimmed += 1;
      return ', ';
    }),
  );

  return {
    text: updated.replace(/,\s+,/g, ',').replace(/ {2,}/g, ' '),
    trimmed,
  };
}

/**
 * Deterministic, seedable post-processor for rewritten text.
 * Never modifies content inside `⟦P1⟧` placeholders.
 */
export function postprocessText(text: string, options: PostprocessOptions): PostprocessResult {
  const rng = createRng(options.seed ?? 42);

  const stockResult = applyStockPhraseRules(text, options.stockPhrases, rng);
  const contracted = applyContractions(stockResult.text, options.tone);
  const rhythmed = adjustRhythm(contracted);
  const emDashResult = capEmDashes(rhythmed);

  return {
    text: emDashResult.text.trim(),
    stockPhrasesRemoved: stockResult.removed,
    emDashesTrimmed: emDashResult.trimmed,
  };
}
