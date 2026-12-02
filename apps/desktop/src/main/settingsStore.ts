import Store from 'electron-store';
import { z } from 'zod';
import type { HardwareProfileId, RoutingMode } from '@humaniser/core';

export interface ProviderSetting {
  enabled: boolean;
  priority: number;
  modelId: string;
}

export interface StyleProfile {
  id: string;
  name: string;
  sample: string;
  createdAt: number;
}

export interface AppSettings {
  providers: Record<string, ProviderSetting>;
  routingDefault: RoutingMode;
  localOnly: boolean;
  hardwareProfileOverride: HardwareProfileId | null;
  theme: 'light' | 'dark';
  styleProfiles: StyleProfile[];
  protectList: string[];
  autosavedDraft: string;
}

export const DEFAULT_PROVIDER_SETTINGS: Record<string, ProviderSetting> = {
  gemini: { enabled: true, priority: 1, modelId: 'gemini-2.0-flash' },
  groq: { enabled: true, priority: 2, modelId: 'llama-3.3-70b-versatile' },
  openrouter: { enabled: true, priority: 3, modelId: 'meta-llama/llama-3.3-70b-instruct:free' },
  cloudflare: { enabled: true, priority: 4, modelId: '@cf/meta/llama-3.1-8b-instruct' },
  mistral: { enabled: true, priority: 5, modelId: 'mistral-small-latest' },
  ollama: { enabled: true, priority: 10, modelId: 'llama3.2:3b' },
};

export const DEFAULT_SETTINGS: AppSettings = {
  providers: DEFAULT_PROVIDER_SETTINGS,
  routingDefault: 'cloud_first',
  localOnly: false,
  hardwareProfileOverride: null,
  theme: 'light',
  styleProfiles: [],
  protectList: [],
  autosavedDraft: '',
};

const ProviderSettingSchema = z.object({
  enabled: z.boolean(),
  priority: z.number().int().min(1).max(100),
  modelId: z.string().min(1).max(200),
});

const StyleProfileSchema = z.object({
  id: z.string().min(1).max(100),
  name: z.string().min(1).max(100),
  sample: z.string().min(1).max(10000),
  createdAt: z.number(),
});

export const AppSettingsSchema = z.object({
  providers: z.record(z.string(), ProviderSettingSchema),
  routingDefault: z.enum(['cloud_first', 'local_first', 'local_only']),
  localOnly: z.boolean(),
  hardwareProfileOverride: z.enum(['lite', 'standard']).nullable(),
  theme: z.enum(['light', 'dark']),
  styleProfiles: z.array(StyleProfileSchema).max(50),
  protectList: z.array(z.string().max(200)).max(200),
  autosavedDraft: z.string().max(100000),
});

export const PartialAppSettingsSchema = AppSettingsSchema.partial();

const store = new Store<{ settings: AppSettings }>({
  name: 'humaniser-settings',
  defaults: {
    settings: DEFAULT_SETTINGS,
  },
});

export function getSettings(): AppSettings {
  const stored = store.get('settings');
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    providers: {
      ...DEFAULT_PROVIDER_SETTINGS,
      ...stored.providers,
    },
  };
}

export function saveSettings(partial: Partial<AppSettings>): AppSettings {
  const parsed = PartialAppSettingsSchema.parse(partial);
  const current = getSettings();
  const next: AppSettings = {
    ...current,
    ...parsed,
    providers: parsed.providers
      ? {
          ...current.providers,
          ...parsed.providers,
        }
      : current.providers,
  };
  store.set('settings', next);
  return next;
}

/**
 * Exports settings as JSON, explicitly excluding any API keys or secrets.
 */
export function exportSettingsJson(): string {
  const current = getSettings();
  const sanitized = AppSettingsSchema.parse(current);
  return JSON.stringify(sanitized, null, 2);
}

/**
 * Imports settings from JSON, validating schema and ignoring any key fields.
 */
export function importSettingsJson(rawJson: string): AppSettings {
  const raw = JSON.parse(rawJson) as Record<string, unknown>;
  // Explicitly strip any accidental key-related fields before parsing
  if (typeof raw === 'object') {
    delete raw.apiKeys;
    delete raw.keys;
    delete raw.secrets;
  }
  const parsed = PartialAppSettingsSchema.parse(raw);
  return saveSettings(parsed);
}
