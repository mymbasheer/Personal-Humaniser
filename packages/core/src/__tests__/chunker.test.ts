import { describe, expect, it } from 'vitest';
import { chunkText } from '../chunker.js';

describe('chunkText', () => {
  it('returns empty array for blank input', () => {
    expect(chunkText('   \n\n  ', { minWords: 10, maxWords: 50 })).toEqual([]);
  });

  it('merges short adjacent paragraphs up to maxWords', () => {
    const text = [
      'First short paragraph.',
      'Second short paragraph.',
      'Third short paragraph.',
    ].join('\n\n');

    const chunks = chunkText(text, { minWords: 5, maxWords: 12 });
    expect(chunks).toHaveLength(1);
    expect(chunks[0]?.text).toBe(text);
    expect(chunks[0]?.prevSentence).toBe('');
  });

  it('splits long paragraphs at sentence boundaries and attaches prevSentence', () => {
    const s1 = 'One two three four five six.';
    const s2 = 'Seven eight nine ten eleven twelve.';
    const s3 = 'Thirteen fourteen fifteen sixteen seventeen eighteen.';
    const text = `${s1} ${s2} ${s3}`;

    const chunks = chunkText(text, { minWords: 4, maxWords: 12 });
    expect(chunks.length).toBeGreaterThanOrEqual(2);
    expect(chunks[0]?.prevSentence).toBe('');
    expect(chunks[1]?.prevSentence).toBe(s2);
  });
});
