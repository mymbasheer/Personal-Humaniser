export interface MeaningCheckOptions {
  threshold?: number;
  embeddingSimilarity?: number | null;
}

export interface MeaningCheckResult {
  passed: boolean;
  method: 'embedding' | 'lexical_fallback';
  score: number;
  missingEntities: string[];
  reason?: string;
}

const DEFAULT_EMBEDDING_THRESHOLD = 0.72;
const DEFAULT_LEXICAL_THRESHOLD = 0.35;

/**
 * Extracts numbers, dates, URLs, emails, quoted strings, and capitalized named entities
 * from text so we can verify they are preserved in the rewrite.
 */
export function extractProtectedEntities(text: string): string[] {
  const entities = new Set<string>();

  // URLs
  for (const match of text.matchAll(/https?:\/\/[^\s)>"']+/gi)) {
    entities.add(match[0]);
  }
  // Emails
  for (const match of text.matchAll(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g)) {
    entities.add(match[0]);
  }
  // Dates (ISO, US/EU numeric, or Month Day, Year)
  for (const match of text.matchAll(
    /\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{2,4}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\s+\d{1,2},?\s+\d{4})\b/g,
  )) {
    entities.add(match[0]);
  }
  // Numbers (integers, decimals, percentages, currency)
  for (const match of text.matchAll(/(?:[$€£]?\b\d+(?:[.,]\d+)*%?)/g)) {
    if (match[0].length > 0) {
      entities.add(match[0]);
    }
  }
  // Quoted strings
  for (const match of text.matchAll(/"([^"]{2,})"|'([^']{2,})'/g)) {
    const inner = match[1] ?? match[2];
    if (inner) entities.add(inner);
  }
  // Capitalized named entities (multi-word or mid-sentence capitalized tokens)
  const sentences = text.split(/(?<=[.!?])\s+/);
  for (const sentence of sentences) {
    const words = sentence.split(/\s+/);
    for (let i = 0; i < words.length; i += 1) {
      const word = words[i];
      if (!word) continue;
      const cleaned = word.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, '');
      if (cleaned.length < 2) continue;
      // Skip first word of sentence unless it's an all-caps acronym
      const isAllCaps = cleaned === cleaned.toUpperCase() && /[A-Z]/.test(cleaned);
      if (i === 0 && !isAllCaps) continue;
      if (/^[A-Z][a-zA-Z0-9-]+$/.test(cleaned)) {
        entities.add(cleaned);
      }
    }
  }

  return Array.from(entities);
}

function tokenize(text: string): Set<string> {
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1);
  return new Set(tokens);
}

/**
 * Computes Jaccard lexical overlap between two strings (0..1).
 * Used as a fallback similarity score when embeddings are unavailable.
 */
export function computeLexicalOverlap(a: string, b: string): number {
  const setA = tokenize(a);
  const setB = tokenize(b);
  if (setA.size === 0 && setB.size === 0) return 1;
  if (setA.size === 0 || setB.size === 0) return 0;

  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

/**
 * Verifies that key entities are preserved and semantic/lexical similarity meets threshold.
 */
export function checkMeaning(
  original: string,
  rewrite: string,
  options: MeaningCheckOptions = {},
): MeaningCheckResult {
  const entities = extractProtectedEntities(original);
  const rewriteLower = rewrite.toLowerCase();
  const missingEntities = entities.filter((entity) => !rewriteLower.includes(entity.toLowerCase()));

  const useEmbedding =
    typeof options.embeddingSimilarity === 'number' && !Number.isNaN(options.embeddingSimilarity);
  const method: 'embedding' | 'lexical_fallback' = useEmbedding ? 'embedding' : 'lexical_fallback';
  const score = useEmbedding
    ? (options.embeddingSimilarity as number)
    : computeLexicalOverlap(original, rewrite);

  const threshold =
    options.threshold ?? (useEmbedding ? DEFAULT_EMBEDDING_THRESHOLD : DEFAULT_LEXICAL_THRESHOLD);

  if (missingEntities.length > 0) {
    return {
      passed: false,
      method,
      score,
      missingEntities,
      reason: `Missing preserved entities: ${missingEntities.join(', ')}`,
    };
  }

  if (score < threshold) {
    return {
      passed: false,
      method,
      score,
      missingEntities: [],
      reason: `Similarity score ${score.toFixed(2)} below threshold ${threshold.toFixed(2)} (${method})`,
    };
  }

  return {
    passed: true,
    method,
    score,
    missingEntities: [],
  };
}
