import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

const ROOT_DIR = resolve(import.meta.dirname, '../../../../');

const ProviderSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  enabled: z.boolean(),
  kind: z.enum(['cloud', 'local']),
  priority: z.number().int().nonnegative(),
  model: z.string().min(1),
  maxInputTokens: z.number().int().positive(),
  maxOutputTokens: z.number().int().positive(),
  requestsPerMin: z.number().int().positive(),
  requestsPerDay: z.number().int().positive(),
  notes: z.string().optional(),
});

const ProvidersConfigSchema = z.object({
  providers: z.array(ProviderSchema).min(1),
});

const HardwareProfileSchema = z.object({
  id: z.enum(['lite', 'standard']),
  maxRamGb: z.number().positive().optional(),
  minRamGb: z.number().positive().optional(),
  defaultRouting: z.enum(['local_first', 'cloud_first', 'local_only', 'cloud_only']),
  localModelClass: z.string().min(1),
  localChunkWords: z.tuple([z.number().int().positive(), z.number().int().positive()]),
  pass2OnLocal: z.boolean(),
  ollamaNumCtx: z.number().int().positive(),
  ollamaKeepAlive: z.string().min(1),
  cloudConcurrency: z.number().int().positive(),
  localConcurrency: z.number().int().positive(),
  minFreeRamMbForLocal: z.number().int().positive(),
  minFreeRamMbForEmbeddings: z.number().int().positive(),
});

const HardwareProfilesConfigSchema = z.object({
  profiles: z.object({
    lite: HardwareProfileSchema,
    standard: HardwareProfileSchema,
  }),
});

const StockPhraseRuleSchema = z.object({
  phrase: z.string().min(1),
  action: z.enum(['replace', 'remove']),
  replacements: z.array(z.string()),
});

const StockPhrasesConfigSchema = z.object({
  phrases: z.array(StockPhraseRuleSchema).min(1),
});

function readJson(relativePath: string): unknown {
  const fullPath = resolve(ROOT_DIR, relativePath);
  return JSON.parse(readFileSync(fullPath, 'utf8')) as unknown;
}

describe('config JSON files', () => {
  it('validates config/providers.config.json', () => {
    const raw = readJson('config/providers.config.json');
    const parsed = ProvidersConfigSchema.parse(raw);
    expect(parsed.providers.length).toBeGreaterThanOrEqual(6);
  });

  it('validates config/hardwareProfiles.json', () => {
    const raw = readJson('config/hardwareProfiles.json');
    const parsed = HardwareProfilesConfigSchema.parse(raw);
    expect(parsed.profiles.lite.defaultRouting).toBe('cloud_first');
    expect(parsed.profiles.standard.defaultRouting).toBe('local_first');
  });

  it('validates config/stockPhrases.json', () => {
    const raw = readJson('config/stockPhrases.json');
    const parsed = StockPhrasesConfigSchema.parse(raw);
    expect(parsed.phrases.length).toBeGreaterThanOrEqual(12);
  });
});
