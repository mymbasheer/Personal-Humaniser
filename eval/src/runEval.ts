import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  runHumanizePipeline,
  type HardwareProfileId,
  type PipelineLlmCallParams,
  type PipelineLlmCallResult,
  type StockPhraseRule,
  type Strength,
} from '@humaniser/core';

export type Genre = 'essay' | 'email' | 'report' | 'blog' | 'product_description';
export type CliStrength = 'light' | 'medium' | 'strong';

export interface EvalPassage {
  id: string;
  genre: Genre;
  title: string;
  text: string;
}

export interface EvalCliOptions {
  provider: string;
  strength: CliStrength;
  machine: string;
  limit?: number;
  writeReport?: boolean;
}

export interface ProviderMetrics {
  providerId: string;
  model: string;
  routeKind: 'local' | 'cloud';
  passagesEvaluated: number;
  totalParagraphs: number;
  meaningPassRate: number;
  flaggedParagraphRate: number;
  stockPhrasesPer1kBefore: number;
  stockPhrasesPer1kAfter: number;
  sentenceStdDevBefore: number;
  sentenceStdDevAfter: number;
  lengthChangePercent: number;
  avgLatencyPer100WordsMs: number;
  localTokensPerSec: number | null;
  errorRatePercent: number;
  compositeScore: number;
}

export interface EvalRunResult {
  reportPath: string | null;
  markdown: string;
  metrics: ProviderMetrics[];
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EVAL_ROOT = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(EVAL_ROOT, '..');

function mapStrength(strength: CliStrength): Strength {
  return strength === 'medium' ? 'balanced' : strength;
}

function detectHardwareProfile(totalRamBytes: number): HardwareProfileId {
  const totalRamGb = totalRamBytes / (1024 ** 3);
  return totalRamGb < 12 ? 'lite' : 'standard';
}

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function sanitizeFilenamePart(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'machine';
}

export async function loadPassages(datasetPath?: string): Promise<EvalPassage[]> {
  const target = datasetPath ?? path.join(EVAL_ROOT, 'dataset', 'passages.json');
  const raw = await fs.readFile(target, 'utf8');
  return JSON.parse(raw) as EvalPassage[];
}

export async function loadStockPhrases(configPath?: string): Promise<StockPhraseRule[]> {
  const target = configPath ?? path.join(REPO_ROOT, 'config', 'stockPhrases.json');
  const raw = await fs.readFile(target, 'utf8');
  const parsed = JSON.parse(raw) as { phrases: StockPhraseRule[] };
  return parsed.phrases;
}

function extractInputBody(userPrompt: string): string {
  const marker = 'Rewrite the following text';
  const idx = userPrompt.indexOf(marker);
  if (idx !== -1) {
    const afterMarker = userPrompt.slice(idx);
    const doubleNewline = afterMarker.indexOf('\n\n');
    if (doubleNewline !== -1) {
      return afterMarker.slice(doubleNewline + 2).trim();
    }
  }
  const lastBreak = userPrompt.lastIndexOf('\n\n');
  if (lastBreak !== -1) {
    return userPrompt.slice(lastBreak + 2).trim();
  }
  return userPrompt.trim();
}

function createMockLlmCaller(): (params: PipelineLlmCallParams) => Promise<PipelineLlmCallResult> {
  return (params: PipelineLlmCallParams): Promise<PipelineLlmCallResult> => {
    const body = extractInputBody(params.user);
    // Deterministic local mock: lightly varies phrasing while preserving protected spans and numbers.
    const rewritten = body
      .replace(/\bIn today's fast-paced world,\s*/gi, 'Today, ')
      .replace(/\bIt is important to note that\s+/gi, 'Notably, ')
      .replace(/\bIt is worth noting that\s+/gi, 'Notably, ')
      .replace(/\bdelve into\b/gi, 'examine')
      .replace(/\bFurthermore,\s*/gi, 'Also, ')
      .replace(/\bMoreover,\s*/gi, 'Besides, ');

    return Promise.resolve({
      text: rewritten,
      providerId: 'mock',
      model: 'mock-deterministic-v1',
      routeKind: 'local',
    });
  };
}

function createGeminiLlmCaller(apiKey: string): (params: PipelineLlmCallParams) => Promise<PipelineLlmCallResult> {
  const model = process.env.GEMINI_MODEL ?? 'gemini-2.0-flash';
  return async (params: PipelineLlmCallParams): Promise<PipelineLlmCallResult> => {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: params.signal,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: params.system }] },
        contents: [{ role: 'user', parts: [{ text: params.user }] }],
        generationConfig: {
          temperature: params.temperature,
          maxOutputTokens: params.maxTokens ?? 1024,
        },
      }),
    });

    if (!res.ok) {
      throw new Error(`Gemini HTTP ${String(res.status)}`);
    }

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ?? '';
    if (!text) {
      throw new Error('Gemini returned empty text');
    }

    return { text, providerId: 'gemini', model, routeKind: 'cloud' };
  };
}

function createOllamaLlmCaller(host: string): (params: PipelineLlmCallParams) => Promise<PipelineLlmCallResult> {
  const model = process.env.OLLAMA_MODEL ?? 'llama3.2:3b';
  return async (params: PipelineLlmCallParams): Promise<PipelineLlmCallResult> => {
    const res = await fetch(`${host.replace(/\/+$/, '')}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: params.signal,
      body: JSON.stringify({
        model,
        stream: false,
        options: { temperature: params.temperature },
        messages: [
          { role: 'system', content: params.system },
          { role: 'user', content: params.user },
        ],
      }),
    });

    if (!res.ok) {
      throw new Error(`Ollama HTTP ${String(res.status)}`);
    }

    const data = (await res.json()) as { message?: { content?: string } };
    const text = data.message?.content?.trim() ?? '';
    if (!text) {
      throw new Error('Ollama returned empty text');
    }

    return { text, providerId: 'ollama', model, routeKind: 'local' };
  };
}

function resolveProviders(requested: string): Array<{
  id: string;
  model: string;
  routeKind: 'local' | 'cloud';
  callLlm: (params: PipelineLlmCallParams) => Promise<PipelineLlmCallResult>;
}> {
  const providers: Array<{
    id: string;
    model: string;
    routeKind: 'local' | 'cloud';
    callLlm: (params: PipelineLlmCallParams) => Promise<PipelineLlmCallResult>;
  }> = [];

  const wantAll = requested === 'all';
  if (requested === 'mock' || wantAll) {
    providers.push({
      id: 'mock',
      model: 'mock-deterministic-v1',
      routeKind: 'local',
      callLlm: createMockLlmCaller(),
    });
  }

  const geminiKey = process.env.GEMINI_API_KEY;
  if ((requested === 'gemini' || wantAll) && geminiKey) {
    providers.push({
      id: 'gemini',
      model: process.env.GEMINI_MODEL ?? 'gemini-2.0-flash',
      routeKind: 'cloud',
      callLlm: createGeminiLlmCaller(geminiKey),
    });
  } else if (requested === 'gemini' && !geminiKey) {
    throw new Error('GEMINI_API_KEY is required when --provider gemini is selected.');
  }

  const ollamaHost = process.env.OLLAMA_HOST ?? 'http://127.0.0.1:11434';
  if (requested === 'ollama') {
    providers.push({
      id: 'ollama',
      model: process.env.OLLAMA_MODEL ?? 'llama3.2:3b',
      routeKind: 'local',
      callLlm: createOllamaLlmCaller(ollamaHost),
    });
  }

  if (providers.length === 0) {
    throw new Error(`Unsupported or unconfigured provider: ${requested}`);
  }

  return providers;
}

export async function runEval(options: EvalCliOptions): Promise<EvalRunResult> {
  const passagesAll = await loadPassages();
  const passages = options.limit ? passagesAll.slice(0, options.limit) : passagesAll;
  const stockPhrases = await loadStockPhrases();

  const totalRamBytes = os.totalmem();
  const freeRamBytes = os.freemem();
  const cpus = os.cpus();
  const hardwareProfile = detectHardwareProfile(totalRamBytes);
  const pipelineStrength = mapStrength(options.strength);

  const providers = resolveProviders(options.provider);
  const metrics: ProviderMetrics[] = [];

  for (const provider of providers) {
    let totalParagraphs = 0;
    let meaningPassed = 0;
    let flaggedParagraphs = 0;
    let stockBeforeTotal = 0;
    let stockAfterTotal = 0;
    let wordsBeforeTotal = 0;
    let wordsAfterTotal = 0;
    let stdDevBeforeSum = 0;
    let stdDevAfterSum = 0;
    let lengthChangeSum = 0;
    let totalDurationMs = 0;
    let errorCount = 0;

    for (const passage of passages) {
      const wordsBefore = countWords(passage.text);
      wordsBeforeTotal += wordsBefore;

      try {
        const res = await runHumanizePipeline(
          {
            text: passage.text,
            tone: 'neutral',
            strength: pipelineStrength,
            routing: provider.routeKind === 'local' ? 'local_only' : 'cloud_only',
            hardwareProfile,
          },
          {
            callLlm: provider.callLlm,
            stockPhrases,
          },
        );

        wordsAfterTotal += countWords(res.rewritten);
        totalParagraphs += res.qualityReport.paragraphs.length;
        meaningPassed += res.qualityReport.paragraphs.filter((p) => p.meaningCheck.passed).length;
        flaggedParagraphs += res.qualityReport.flaggedCount;
        stockBeforeTotal += res.qualityReport.stockPhrasesBefore;
        stockAfterTotal += res.qualityReport.stockPhrasesAfter;
        stdDevBeforeSum += res.qualityReport.sentenceLengthStdDevBefore;
        stdDevAfterSum += res.qualityReport.sentenceLengthStdDevAfter;
        lengthChangeSum += res.qualityReport.lengthChangePercent;
        totalDurationMs += res.totalDurationMs;
      } catch {
        errorCount += 1;
      }
    }

    const okPassages = Math.max(1, passages.length - errorCount);
    const meaningPassRate = totalParagraphs > 0 ? (meaningPassed / totalParagraphs) * 100 : 0;
    const flaggedParagraphRate = totalParagraphs > 0 ? (flaggedParagraphs / totalParagraphs) * 100 : 0;
    const stockPer1kBefore = wordsBeforeTotal > 0 ? (stockBeforeTotal / wordsBeforeTotal) * 1000 : 0;
    const stockPer1kAfter = wordsAfterTotal > 0 ? (stockAfterTotal / wordsAfterTotal) * 1000 : 0;
    const avgLatencyPer100WordsMs =
      wordsBeforeTotal > 0 ? (totalDurationMs / wordsBeforeTotal) * 100 : 0;
    const approxTokens = wordsAfterTotal * 1.3;
    const localTokensPerSec =
      provider.routeKind === 'local' && totalDurationMs > 0
        ? approxTokens / (totalDurationMs / 1000)
        : null;
    const errorRatePercent = passages.length > 0 ? (errorCount / passages.length) * 100 : 0;

    const compositeScore = Number(
      (meaningPassRate * 0.6 + (100 - flaggedParagraphRate) * 0.25 + (100 - errorRatePercent) * 0.15).toFixed(2),
    );

    metrics.push({
      providerId: provider.id,
      model: provider.model,
      routeKind: provider.routeKind,
      passagesEvaluated: passages.length,
      totalParagraphs,
      meaningPassRate,
      flaggedParagraphRate,
      stockPhrasesPer1kBefore: stockPer1kBefore,
      stockPhrasesPer1kAfter: stockPer1kAfter,
      sentenceStdDevBefore: stdDevBeforeSum / okPassages,
      sentenceStdDevAfter: stdDevAfterSum / okPassages,
      lengthChangePercent: lengthChangeSum / okPassages,
      avgLatencyPer100WordsMs,
      localTokensPerSec,
      errorRatePercent,
      compositeScore,
    });
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const cpuModel = cpus[0]?.model ?? 'unknown';
  const lines: string[] = [
    `# Humaniser Evaluation Report`,
    '',
    `- **Machine:** ${options.machine}`,
    `- **Total / Free RAM:** ${(totalRamBytes / 1024 ** 3).toFixed(2)} GB / ${(freeRamBytes / 1024 ** 3).toFixed(2)} GB`,
    `- **CPU:** ${cpuModel} (${String(cpus.length)} cores)`,
    `- **Hardware Profile:** ${hardwareProfile}`,
    `- **Strength:** ${options.strength} (pipeline: ${pipelineStrength})`,
    `- **Models:** ${metrics.map((m) => `${m.providerId}=${m.model}`).join(', ')}`,
    `- **Passages:** ${String(passages.length)}`,
    '',
    '## Per-Provider Metrics',
    '',
    '| Provider | Model | Meaning Pass % | Flagged Para % | Stock / 1k (Before -> After) | Sent StdDev (Before -> After) | Length Change % | Avg Latency / 100w (ms) | Local tok/s | 429/Error % | Blind Quality Score (1-5) |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: |',
  ];

  for (const m of metrics) {
    lines.push(
      `| ${m.providerId} | ${m.model} | ${m.meaningPassRate.toFixed(1)}% | ${m.flaggedParagraphRate.toFixed(1)}% | ${m.stockPhrasesPer1kBefore.toFixed(2)} -> ${m.stockPhrasesPer1kAfter.toFixed(2)} | ${m.sentenceStdDevBefore.toFixed(2)} -> ${m.sentenceStdDevAfter.toFixed(2)} | ${m.lengthChangePercent.toFixed(1)}% | ${m.avgLatencyPer100WordsMs.toFixed(2)} | ${m.localTokensPerSec !== null ? m.localTokensPerSec.toFixed(1) : 'N/A'} | ${m.errorRatePercent.toFixed(1)}% | |`,
    );
  }

  const ranked = [...metrics].sort((a, b) => b.compositeScore - a.compositeScore);
  lines.push(
    '',
    '## Ranked Summary',
    '',
    '| Rank | Provider | Model | Composite Score | Meaning Pass % | Error % |',
    '| ---: | --- | --- | ---: | ---: | ---: |',
  );
  ranked.forEach((m, idx) => {
    lines.push(
      `| ${String(idx + 1)} | ${m.providerId} | ${m.model} | ${m.compositeScore.toFixed(2)} | ${m.meaningPassRate.toFixed(1)}% | ${m.errorRatePercent.toFixed(1)}% |`,
    );
  });

  const markdown = lines.join('\n') + '\n';
  let reportPath: string | null = null;
  if (options.writeReport !== false) {
    const reportsDir = path.join(EVAL_ROOT, 'reports');
    await fs.mkdir(reportsDir, { recursive: true });
    const filename = `${timestamp}-${sanitizeFilenamePart(options.machine)}.md`;
    reportPath = path.join(reportsDir, filename);
    await fs.writeFile(reportPath, markdown, 'utf8');
  }

  return { reportPath, markdown, metrics };
}
