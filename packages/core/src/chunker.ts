export interface ChunkOptions {
  minWords: number;
  maxWords: number;
}

export interface TextChunk {
  index: number;
  text: string;
  wordCount: number;
  prevSentence: string;
}

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function getLastSentence(text: string): string {
  const sentences = splitSentences(text);
  if (sentences.length === 0) {
    return text.trim();
  }
  return sentences[sentences.length - 1] ?? '';
}

/**
 * Splits text into chunks by paragraph, merging short adjacent paragraphs
 * up to `maxWords` and splitting long paragraphs at sentence boundaries.
 * Attaches `prevSentence` from the previous chunk as read-only continuity context.
 */
export function chunkText(text: string, options: ChunkOptions): TextChunk[] {
  const { maxWords } = options;
  const paragraphs = text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);

  if (paragraphs.length === 0) {
    return [];
  }

  // First, expand any paragraph exceeding maxWords into sentence-grouped segments
  const segments: Array<{ text: string; isParagraphStart: boolean }> = [];

  for (const para of paragraphs) {
    if (countWords(para) <= maxWords) {
      segments.push({ text: para, isParagraphStart: true });
      continue;
    }

    const sentences = splitSentences(para);
    let current = '';
    let firstInPara = true;

    for (const sentence of sentences) {
      const candidate = current ? `${current} ${sentence}` : sentence;
      if (current && countWords(candidate) > maxWords) {
        segments.push({ text: current, isParagraphStart: firstInPara });
        firstInPara = false;
        current = sentence;
      } else {
        current = candidate;
      }
    }

    if (current) {
      segments.push({ text: current, isParagraphStart: firstInPara });
    }
  }

  // Next, merge adjacent segments up to maxWords
  const rawChunks: string[] = [];
  let buffer = '';

  for (const seg of segments) {
    if (!buffer) {
      buffer = seg.text;
      continue;
    }

    const separator = seg.isParagraphStart ? '\n\n' : ' ';
    const candidate = `${buffer}${separator}${seg.text}`;

    if (countWords(candidate) <= maxWords) {
      buffer = candidate;
    } else {
      rawChunks.push(buffer);
      buffer = seg.text;
    }
  }

  if (buffer) {
    rawChunks.push(buffer);
  }

  return rawChunks.map((chunkTextValue, index) => ({
    index,
    text: chunkTextValue,
    wordCount: countWords(chunkTextValue),
    prevSentence: index === 0 ? '' : getLastSentence(rawChunks[index - 1] ?? ''),
  }));
}
