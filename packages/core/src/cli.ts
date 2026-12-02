import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chunkText } from './chunker.js';
import { buildRewritePrompt } from './prompts.js';
import { reassembleChunks } from './reassemble.js';
import { protectSpans, restoreSpans } from './spanProtection.js';
import type { Strength, Tone } from './types.js';

interface GeminiPart {
  text?: string;
}

interface GeminiCandidate {
  content?: {
    parts?: GeminiPart[];
  };
}

interface GeminiResponse {
  candidates?: GeminiCandidate[];
  error?: {
    message?: string;
  };
}

interface CliArgs {
  filePath: string;
  tone: Tone;
  strength: Strength;
  model: string;
  styleSample?: string;
}

function parseArgs(argv: string[]): CliArgs {
  let filePath = '';
  let tone: Tone = 'neutral';
  let strength: Strength = 'balanced';
  let model = 'gemini-2.0-flash';
  let styleSample: string | undefined;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg) continue;

    if (arg === '--tone' && argv[i + 1]) {
      tone = argv[++i] as Tone;
    } else if (arg === '--strength' && argv[i + 1]) {
      strength = argv[++i] as Strength;
    } else if (arg === '--model' && argv[i + 1]) {
      model = argv[++i] ?? model;
    } else if (arg === '--style' && argv[i + 1]) {
      styleSample = argv[++i];
    } else if (!arg.startsWith('--') && !filePath) {
      filePath = arg;
    }
  }

  if (!filePath) {
    throw new Error(
      'Usage: node dist/cli.js <input-file> [--tone casual|neutral|academic|professional] [--strength light|balanced|strong] [--model gemini-2.0-flash] [--style "..."]'
    );
  }

  return { filePath, tone, strength, model, styleSample };
}

async function callGemini(
  apiKey: string,
  model: string,
  systemPrompt: string,
  userPrompt: string
): Promise<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: systemPrompt }],
      },
      contents: [
        {
          role: 'user',
          parts: [{ text: userPrompt }],
        },
      ],
      generationConfig: {
        temperature: 0.7,
      },
    }),
  });

  const data = (await response.json()) as GeminiResponse;

  if (!response.ok) {
    const msg = data.error?.message ?? `HTTP ${String(response.status)}`;
    throw new Error(`Gemini API error: ${msg}`);
  }

  const text = data.candidates?.[0]?.content?.parts
    ?.map((p) => p.text ?? '')
    .join('')
    .trim();

  if (!text) {
    throw new Error('Gemini API returned an empty response.');
  }

  return text;
}

async function main(): Promise<void> {
  const apiKey = process.env['GEMINI_API_KEY'];
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY environment variable is required.');
  }

  const args = parseArgs(process.argv.slice(2));
  const rawText = await readFile(resolve(args.filePath), 'utf8');

  const { masked, spans } = protectSpans(rawText);
  const chunks = chunkText(masked, { minWords: 120, maxWords: 380 });

  const rewrittenChunks: string[] = [];
  for (const chunk of chunks) {
    const { system, user } = buildRewritePrompt({
      tone: args.tone,
      strength: args.strength,
      passage: chunk.text,
      prevSentence: chunk.prevSentence,
      styleSample: args.styleSample,
    });

    const rewritten = await callGemini(apiKey, args.model, system, user);
    rewrittenChunks.push(rewritten);
  }

  const reassembled = reassembleChunks(rewrittenChunks);
  const restored = restoreSpans(reassembled, spans);
  process.stdout.write(`${restored}\n`);
}

main().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err);
  process.stderr.write(`Error: ${message}\n`);
  process.exitCode = 1;
});
