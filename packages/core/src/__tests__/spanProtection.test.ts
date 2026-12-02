import { describe, expect, it } from 'vitest';
import { protectSpans, restoreSpans } from '../spanProtection.js';

describe('spanProtection', () => {
  it('preserves fenced and inline code blocks in round-trip', () => {
    const input =
      'Use `const x = 1` inline and:\n```ts\nconst y = 2;\n```\nfor blocks.';
    const { masked, spans } = protectSpans(input);
    expect(masked).not.toContain('const x = 1');
    expect(masked).not.toContain('const y = 2;');
    expect(spans.filter((s) => s.category === 'code')).toHaveLength(2);
    expect(restoreSpans(masked, spans)).toBe(input);
  });

  it('preserves URLs and emails in round-trip', () => {
    const input =
      'Visit https://example.com/docs?a=1&b=2 or email support@example.org for help.';
    const { masked, spans } = protectSpans(input);
    expect(masked).not.toContain('https://example.com/docs?a=1&b=2');
    expect(masked).not.toContain('support@example.org');
    expect(restoreSpans(masked, spans)).toBe(input);
  });

  it('preserves straight and curly quoted strings', () => {
    const input =
      'She said "hello world" and then “another quote” in the same paragraph.';
    const { masked, spans } = protectSpans(input);
    expect(masked).not.toContain('"hello world"');
    expect(masked).not.toContain('“another quote”');
    expect(restoreSpans(masked, spans)).toBe(input);
  });

  it('preserves citations, dates, and numbers with units', () => {
    const input =
      'According to (Smith et al., 2020) and [1, 2], on 2024-05-12 the payload weighed 12 kg, cost $100, ran in 2.5 ms, and reached 50%.';
    const { masked, spans } = protectSpans(input);
    expect(masked).not.toContain('(Smith et al., 2020)');
    expect(masked).not.toContain('[1, 2]');
    expect(masked).not.toContain('2024-05-12');
    expect(masked).not.toContain('12 kg');
    expect(masked).not.toContain('$100');
    expect(masked).not.toContain('2.5 ms');
    expect(masked).not.toContain('50%');
    expect(restoreSpans(masked, spans)).toBe(input);
  });

  it('preserves custom protectList terms with whole-word case-sensitive matching', () => {
    const input = 'HumaniserCore is great, while humanisercore is lowercase.';
    const { masked, spans } = protectSpans(input, ['HumaniserCore']);
    expect(masked).not.toContain('HumaniserCore');
    expect(masked).toContain('humanisercore');
    expect(spans.some((s) => s.original === 'HumaniserCore')).toBe(true);
    expect(restoreSpans(masked, spans)).toBe(input);
  });
});
