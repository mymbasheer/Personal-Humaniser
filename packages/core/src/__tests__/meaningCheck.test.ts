import { describe, expect, it } from 'vitest';
import { checkMeaning, computeLexicalOverlap } from '../meaningCheck.js';

describe('meaningCheck', () => {
  it('flags when a number or named entity is changed or missing', () => {
    const original = 'In 2024, AcmeCorp released GPT-4o at https://example.com for $20.';
    const altered = 'In 2023, BetaCorp released a model at https://example.com for $20.';

    const result = checkMeaning(original, altered, { embeddingSimilarity: 0.9 });
    expect(result.passed).toBe(false);
    expect(result.missingEntities).toContain('2024');
    expect(result.missingEntities).toContain('AcmeCorp');
  });

  it('uses lexical fallback when embeddingSimilarity is null', () => {
    const original = 'The local cache stores up to 500 items in memory for fast lookup.';
    const rewrite = 'For quick lookup, the local cache holds up to 500 items in memory.';

    const result = checkMeaning(original, rewrite, { embeddingSimilarity: null });
    expect(result.method).toBe('lexical_fallback');
    expect(result.passed).toBe(true);
    expect(result.score).toBe(computeLexicalOverlap(original, rewrite));
  });
});
