import { describe, expect, it } from 'vitest';
import { runHumanizePipeline } from '../pipeline.js';
import type { StockPhraseRule } from '../types.js';

const STOCK_PHRASES: StockPhraseRule[] = [
  { phrase: 'delve into', action: 'replace', replacements: ['explore'] },
];

describe('runHumanizePipeline', () => {
  it('runs the full pipeline and produces a quality report', async () => {
    const progressEvents: Array<{ completed: number; total: number; status: string }> = [];
    const response = await runHumanizePipeline(
      {
        text: 'We will delve into 42 samples from `https://example.com` today.',
        tone: 'casual',
        strength: 'balanced',
        routing: 'local_first',
        hardwareProfile: 'standard',
        seed: 7,
      },
      {
        stockPhrases: STOCK_PHRASES,
        callLlm: ({ user }) => {
          if (user.includes('Rewrite')) {
            return Promise.resolve({
              text: 'We will delve into 42 samples from ⟦P1⟧ today.',
              providerId: 'mock-cloud',
              model: 'mock-model',
              routeKind: 'cloud',
            });
          }
          return Promise.resolve({
            text: 'We will delve into 42 samples from ⟦P1⟧ today.',
            providerId: 'mock-cloud',
            model: 'mock-model',
            routeKind: 'cloud',
          });
        },
        onProgress: (ev) => {
          progressEvents.push({ completed: ev.completed, total: ev.total, status: ev.status });
        },
      },
    );

    expect(response.rewritten).toContain('42');
    expect(response.rewritten).toContain('`https://example.com`');
    expect(response.rewritten.toLowerCase()).not.toContain('delve into');
    expect(response.qualityReport.stockPhrasesBefore).toBe(1);
    expect(response.qualityReport.stockPhrasesAfter).toBe(0);
    expect(response.qualityReport.flaggedCount).toBe(0);
    expect(progressEvents).toEqual([{ completed: 1, total: 1, status: 'ok' }]);
  });

  it('retries up to 2 times on meaning check failure, then keeps original and flags', async () => {
    let calls = 0;
    const original = 'The 2025 budget is $1500 for AcmeCorp.';

    const response = await runHumanizePipeline(
      {
        text: original,
        tone: 'neutral',
        strength: 'light',
        routing: 'local_only',
        hardwareProfile: 'lite',
      },
      {
        stockPhrases: [],
        callLlm: () => {
          calls += 1;
          return Promise.resolve({
            text: 'Completely different text with wrong numbers.',
            providerId: 'mock-local',
            model: 'qwen-local',
            routeKind: 'local',
          });
        },
      },
    );

    // 1 initial + 2 retries = 3 attempts (Pass 2 skipped for 'light' strength)
    expect(calls).toBe(3);
    expect(response.rewritten).toBe(original);
    expect(response.paragraphs[0]?.status).toBe('flagged');
    expect(response.paragraphs[0]?.attempts).toBe(3);
    expect(response.qualityReport.flaggedCount).toBe(1);
  });
});
