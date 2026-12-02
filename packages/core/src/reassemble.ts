/**
 * Joins rewritten chunks into a single document, normalizing paragraph
 * boundaries with `\n\n`.
 */
export function reassembleChunks(chunks: string[]): string {
  return chunks
    .map((chunk) => chunk.trim())
    .filter((chunk) => chunk.length > 0)
    .join('\n\n')
    .replace(/\n{3,}/g, '\n\n');
}
