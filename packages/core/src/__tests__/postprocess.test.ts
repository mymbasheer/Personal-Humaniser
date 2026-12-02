import { describe, expect, it } from 'vitest';
import { computeSentenceLengthStdDev, postprocessText } from '../postprocess.js';
import type { StockPhraseRule } from '../types.js';

const RULES: StockPhraseRule[] = [
  { phrase: 'delve into', action: 'replace', replacements: ['explore', 'examine'] },
  { phrase: 'moreover', action: 'replace', replacements: ['also', 'besides'] },
];

describe('postprocessText', () => {
  it('reduces stock phrases deterministically with a seed', () => {
    const input = 'We will delve into this topic. Moreover, we will test it.';
    const first = postprocessText(input, { tone: 'neutral', stockPhrases: RULES, seed: 123 });
    const second = postprocessText(input, { tone: 'neutral', stockPhrases: RULES, seed: 123 });

    expect(first.text).toBe(second.text);
    expect(first.stockPhrasesRemoved).toBe(2);
    expect(first.text.toLowerCase()).not.toContain('delve into');
    expect(first.text.toLowerCase()).not.toContain('moreover');
  });

  it('applies contractions for casual and neutral tones, but not professional or academic', () => {
    const input = 'We do not think it is ready, and we cannot ship yet.';
    const casual = postprocessText(input, { tone: 'casual', stockPhrases: [] });
    const neutral = postprocessText(input, { tone: 'neutral', stockPhrases: [] });
    const professional = postprocessText(input, { tone: 'professional', stockPhrases: [] });
    const academic = postprocessText(input, { tone: 'academic', stockPhrases: [] });

    expect(casual.text).toContain("don't");
    expect(casual.text).toContain("it's");
    expect(casual.text).toContain("can't");
    expect(neutral.text).toContain("don't");
    expect(professional.text).toContain('do not');
    expect(academic.text).toContain('cannot');
  });

  it('caps em dashes to at most 1 per ~150 words', () => {
    const input = 'First point — second point — third point — fourth point.';
    const result = postprocessText(input, { tone: 'neutral', stockPhrases: [] });
    const emDashCount = (result.text.match(/—/g) ?? []).length;

    expect(emDashCount).toBe(1);
    expect(result.emDashesTrimmed).toBe(2);
  });

  it('adjusts rhythm when sentence-length standard deviation is low', () => {
    const uniform =
      'The system runs fast. The system scales well. The system stays stable.';
    const stdBefore = computeSentenceLengthStdDev(uniform);
    const result = postprocessText(uniform, { tone: 'neutral', stockPhrases: [] });
    const stdAfter = computeSentenceLengthStdDev(result.text);

    expect(stdBefore).toBe(0);
    expect(stdAfter).toBeGreaterThan(0);
  });

  it('never modifies content inside ⟦P1⟧ placeholders', () => {
    const input = 'We do not delve into ⟦P1⟧, and we cannot — ever — change ⟦P2⟧.';
    const result = postprocessText(input, { tone: 'casual', stockPhrases: RULES });

    expect(result.text).toContain('⟦P1⟧');
    expect(result.text).toContain('⟦P2⟧');
    expect(result.text).toContain("don't");
  });
});
