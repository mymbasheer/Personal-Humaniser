import { describe, expect, it } from 'vitest';
import { loadPassages, runEval, type Genre } from '../runEval.js';

describe('eval dataset and runner', () => {
  it('loads at least 30 passages across all 5 genres', async () => {
    const passages = await loadPassages();
    expect(passages.length).toBeGreaterThanOrEqual(30);

    const genres: Genre[] = ['essay', 'email', 'report', 'blog', 'product_description'];
    for (const genre of genres) {
      const count = passages.filter((p) => p.genre === genre).length;
      expect(count).toBeGreaterThanOrEqual(6);
    }

    for (const p of passages) {
      expect(p.id.length).toBeGreaterThan(0);
      expect(p.title.length).toBeGreaterThan(0);
      expect(p.text.length).toBeGreaterThan(20);
    }
  });

  it('runs in mock mode on a subset and generates markdown report', async () => {
    const result = await runEval({
      provider: 'mock',
      strength: 'medium',
      machine: 'vitest-ci',
      limit: 5,
      writeReport: false,
    });

    expect(result.reportPath).toBeNull();
    expect(result.metrics).toHaveLength(1);
    expect(result.metrics[0]?.providerId).toBe('mock');
    expect(result.metrics[0]?.passagesEvaluated).toBe(5);
    expect(result.metrics[0]?.errorRatePercent).toBe(0);

    expect(result.markdown).toContain('# Humaniser Evaluation Report');
    expect(result.markdown).toContain('**Machine:** vitest-ci');
    expect(result.markdown).toContain('## Per-Provider Metrics');
    expect(result.markdown).toContain('Blind Quality Score (1-5)');
    expect(result.markdown).toContain('## Ranked Summary');
  });
});
