import { chunkText } from './chunker.js';
import { checkMeaning, type MeaningCheckResult } from './meaningCheck.js';
import {
  computeSentenceLengthStdDev,
  countStockPhrases,
  postprocessText,
} from './postprocess.js';
import { buildEditPrompt, buildRewritePrompt } from './prompts.js';
import { reassembleChunks } from './reassemble.js';
import { protectSpans, restoreSpans } from './spanProtection.js';
import type {
  HardwareProfileId,
  RewriteRequest,
  StockPhraseRule,
} from './types.js';

export interface PipelineLlmCallParams {
  system: string;
  user: string;
  temperature: number;
  maxTokens?: number;
  signal?: AbortSignal;
}

export interface PipelineLlmCallResult {
  text: string;
  providerId: string;
  model: string;
  routeKind: 'local' | 'cloud';
}

export interface PipelineProgressEvent {
  completed: number;
  total: number;
  paragraphIndex: number;
  status: 'ok' | 'flagged';
}

export interface PipelineRequest extends RewriteRequest {
  seed?: number;
}

export interface PipelineDeps {
  callLlm: (params: PipelineLlmCallParams) => Promise<PipelineLlmCallResult>;
  stockPhrases: StockPhraseRule[];
  computeEmbeddingSimilarity?: (a: string, b: string) => Promise<number | null>;
  onProgress?: (event: PipelineProgressEvent) => void;
  signal?: AbortSignal;
  pass2OnLocal?: boolean;
  meaningThreshold?: number;
  chunkTargetWords?: number;
  chunkMaxWords?: number;
}

export interface PipelineParagraphReport {
  index: number;
  original: string;
  rewritten: string;
  status: 'ok' | 'flagged';
  attempts: number;
  providerId: string;
  model: string;
  routeKind: 'local' | 'cloud';
  meaningCheck: MeaningCheckResult;
  durationMs: number;
}

export interface PipelineQualityReport {
  paragraphs: PipelineParagraphReport[];
  stockPhrasesBefore: number;
  stockPhrasesAfter: number;
  sentenceLengthStdDevBefore: number;
  sentenceLengthStdDevAfter: number;
  lengthChangePercent: number;
  similarityMethodNote: string;
  flaggedCount: number;
}

export interface PipelineResponse {
  original: string;
  rewritten: string;
  paragraphs: PipelineParagraphReport[];
  qualityReport: PipelineQualityReport;
  totalDurationMs: number;
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    const err = new Error('Pipeline aborted');
    err.name = 'AbortError';
    throw err;
  }
}

function shouldSkipPass2(
  strength: RewriteRequest['strength'],
  hardwareProfile: HardwareProfileId,
  routeKind: 'local' | 'cloud',
  pass2OnLocal: boolean | undefined,
): boolean {
  if (strength === 'light') return true;
  if (hardwareProfile === 'lite' && routeKind === 'local' && !pass2OnLocal) {
    return true;
  }
  return false;
}

export async function runHumanizePipeline(
  request: PipelineRequest,
  deps: PipelineDeps,
): Promise<PipelineResponse> {
  const pipelineStart = Date.now();
  throwIfAborted(deps.signal);

  // 1. Protect spans
  const protectedResult = protectSpans(request.text);

  // 2. Chunk
  const chunks = chunkText(protectedResult.masked, {
    minWords: deps.chunkTargetWords ?? 180,
    maxWords: deps.chunkMaxWords ?? 260,
  });

  const paragraphReports: PipelineParagraphReport[] = [];
  const finalChunks: string[] = [];
  let usedEmbedding = false;
  let usedLexicalFallback = false;

  for (let i = 0; i < chunks.length; i += 1) {
    throwIfAborted(deps.signal);
    const chunk = chunks[i];
    if (!chunk) continue;
    const chunkStart = Date.now();
    const originalRestored = restoreSpans(chunk.text, protectedResult.spans);

    let finalRewritten = originalRestored;
    let status: 'ok' | 'flagged' = 'flagged';
    let attempts = 0;
    let lastProviderId = 'original';
    let lastModel = 'original';
    let lastRouteKind: 'local' | 'cloud' = 'local';
    let lastMeaningCheck: MeaningCheckResult = {
      passed: false,
      method: 'lexical_fallback',
      score: 0,
      missingEntities: [],
      reason: 'Not evaluated',
    };

    const maxAttempts = 3; // 1 initial + up to 2 retries
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      throwIfAborted(deps.signal);
      attempts = attempt + 1;
      const baseTemp = request.strength === 'strong' ? 0.75 : 0.55;
      const temperature = Math.max(0.1, Number((baseTemp - attempt * 0.25).toFixed(2)));

      // 3. Pass 1 (Rewrite)
      const rewritePrompt = buildRewritePrompt({
        passage: chunk.text,
        tone: request.tone,
        strength: request.strength,
        prevSentence: chunk.prevSentence,
      });

      const strictSuffix =
        attempt > 0
          ? '\n\nIMPORTANT: Preserve every number, date, URL, email, quoted string, and named entity exactly. Stay very close to the original meaning.'
          : '';

      const pass1Result = await deps.callLlm({
        system: rewritePrompt.system,
        user: `${rewritePrompt.user}${strictSuffix}`,
        temperature,
        signal: deps.signal,
      });

      lastProviderId = pass1Result.providerId;
      lastModel = pass1Result.model;
      lastRouteKind = pass1Result.routeKind;

      let candidate = pass1Result.text;

      // 4. Pass 2 (Edit)
      if (
        !shouldSkipPass2(
          request.strength,
          request.hardwareProfile,
          pass1Result.routeKind,
          deps.pass2OnLocal,
        )
      ) {
        const editPrompt = buildEditPrompt({
          passage: candidate,
          tone: request.tone,
          prevSentence: chunk.prevSentence,
        });
        const pass2Result = await deps.callLlm({
          system: editPrompt.system,
          user: editPrompt.user,
          temperature: Math.max(0.1, temperature - 0.1),
          signal: deps.signal,
        });
        candidate = pass2Result.text;
        lastProviderId = pass2Result.providerId;
        lastModel = pass2Result.model;
        lastRouteKind = pass2Result.routeKind;
      }

      // 5. Post-process
      const postprocessed = postprocessText(candidate, {
        tone: request.tone,
        stockPhrases: deps.stockPhrases,
        seed: (request.seed ?? 42) + i + attempt,
        protectedSpans: protectedResult.spans,
      });

      // 6. Meaning check (after placeholder restoration)
      const rewrittenRestored = restoreSpans(postprocessed.text, protectedResult.spans);
      const embeddingSimilarity = deps.computeEmbeddingSimilarity
        ? await deps.computeEmbeddingSimilarity(originalRestored, rewrittenRestored)
        : null;

      const meaningResult = checkMeaning(originalRestored, rewrittenRestored, {
        threshold: deps.meaningThreshold,
        embeddingSimilarity,
      });

      if (meaningResult.method === 'embedding') {
        usedEmbedding = true;
      } else {
        usedLexicalFallback = true;
      }

      lastMeaningCheck = meaningResult;
      if (meaningResult.passed) {
        finalRewritten = rewrittenRestored;
        status = 'ok';
        break;
      }
    }

    if (status === 'flagged') {
      finalRewritten = originalRestored;
    }

    finalChunks.push(finalRewritten);
    paragraphReports.push({
      index: i,
      original: originalRestored,
      rewritten: finalRewritten,
      status,
      attempts,
      providerId: lastProviderId,
      model: lastModel,
      routeKind: lastRouteKind,
      meaningCheck: lastMeaningCheck,
      durationMs: Date.now() - chunkStart,
    });

    deps.onProgress?.({
      completed: i + 1,
      total: chunks.length,
      paragraphIndex: i,
      status,
    });
  }

  // 7. Reassemble & produce QualityReport
  const rewritten = reassembleChunks(finalChunks);
  const stockPhrasesBefore = countStockPhrases(request.text, deps.stockPhrases);
  const stockPhrasesAfter = countStockPhrases(rewritten, deps.stockPhrases);
  const sentenceLengthStdDevBefore = computeSentenceLengthStdDev(request.text);
  const sentenceLengthStdDevAfter = computeSentenceLengthStdDev(rewritten);
  const lengthChangePercent =
    request.text.length === 0
      ? 0
      : Number((((rewritten.length - request.text.length) / request.text.length) * 100).toFixed(2));

  let similarityMethodNote = 'Lexical overlap fallback used (embeddings unavailable)';
  if (usedEmbedding && usedLexicalFallback) {
    similarityMethodNote = 'Mixed: local embeddings with lexical overlap fallback';
  } else if (usedEmbedding) {
    similarityMethodNote = 'Local embeddings used for meaning check';
  }

  const qualityReport: PipelineQualityReport = {
    paragraphs: paragraphReports,
    stockPhrasesBefore,
    stockPhrasesAfter,
    sentenceLengthStdDevBefore,
    sentenceLengthStdDevAfter,
    lengthChangePercent,
    similarityMethodNote,
    flaggedCount: paragraphReports.filter((p) => p.status === 'flagged').length,
  };

  return {
    original: request.text,
    rewritten,
    paragraphs: paragraphReports,
    qualityReport,
    totalDurationMs: Date.now() - pipelineStart,
  };
}
