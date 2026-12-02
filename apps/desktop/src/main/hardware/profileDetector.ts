import { existsSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { app } from 'electron';

export type HardwareProfileId = 'lite' | 'standard';

export interface HardwareProfile {
  id: HardwareProfileId;
  maxRamGb?: number;
  minRamGb?: number;
  defaultRouting: 'cloud_first' | 'local_first';
  localModelClass: string;
  localChunkWords: [number, number];
  pass2OnLocal: boolean;
  ollamaNumCtx: number;
  ollamaKeepAlive: string;
  cloudConcurrency: number;
  localConcurrency: number;
  minFreeRamMbForLocal: number;
  minFreeRamMbForEmbeddings: number;
}

interface HardwareProfilesConfig {
  profiles: Record<HardwareProfileId, HardwareProfile>;
}

export interface DetectedHardwareProfile {
  profile: HardwareProfile;
  totalRamMb: number;
  freeRamMb: number;
  cpuModel: string;
  cpuCores: number;
  gpuInfo?: unknown;
  overridden: boolean;
}

export interface LocalMemoryStatus {
  ok: boolean;
  freeRamMb: number;
  warning?: string;
}

const BYTES_PER_MB = 1024 * 1024;
const BYTES_PER_GB = 1024 * 1024 * 1024;

function resolveHardwareProfilesPath(): string {
  const candidates = [
    path.resolve(process.cwd(), 'config', 'hardwareProfiles.json'),
    path.resolve(process.cwd(), '..', '..', 'config', 'hardwareProfiles.json'),
    path.resolve(__dirname, '..', '..', '..', '..', '..', 'config', 'hardwareProfiles.json'),
  ];

  try {
    if (app.isPackaged && process.resourcesPath) {
      candidates.unshift(path.join(process.resourcesPath, 'config', 'hardwareProfiles.json'));
    }
    const appPath = app.getAppPath();
    if (appPath) {
      candidates.unshift(path.resolve(appPath, 'config', 'hardwareProfiles.json'));
      candidates.unshift(path.resolve(appPath, '..', '..', 'config', 'hardwareProfiles.json'));
    }
  } catch {
    // Ignore when running outside Electron app lifecycle (e.g. unit tests).
  }

  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }

  throw new Error('Unable to locate config/hardwareProfiles.json');
}

export function loadHardwareProfiles(): Record<HardwareProfileId, HardwareProfile> {
  const configPath = resolveHardwareProfilesPath();
  const raw = readFileSync(configPath, 'utf-8');
  const parsed = JSON.parse(raw) as HardwareProfilesConfig;
  return parsed.profiles;
}

export async function detectHardwareProfile(
  override?: HardwareProfileId,
): Promise<DetectedHardwareProfile> {
  const profiles = loadHardwareProfiles();
  const totalBytes = os.totalmem();
  const freeBytes = os.freemem();
  const cpus = os.cpus();

  const totalRamMb = Math.floor(totalBytes / BYTES_PER_MB);
  const freeRamMb = Math.floor(freeBytes / BYTES_PER_MB);
  const totalRamGb = totalBytes / BYTES_PER_GB;

  const cpuModel = cpus[0]?.model ?? 'unknown';
  const cpuCores = cpus.length;

  let gpuInfo: unknown;
  try {
    if (typeof app.getGPUInfo === 'function') {
      gpuInfo = await app.getGPUInfo('basic');
    }
  } catch {
    gpuInfo = undefined;
  }

  const autoId: HardwareProfileId = totalRamGb >= 12 ? 'standard' : 'lite';
  const selectedId = override ?? autoId;
  const profile = profiles[selectedId];

  return {
    profile,
    totalRamMb,
    freeRamMb,
    cpuModel,
    cpuCores,
    gpuInfo,
    overridden: override !== undefined,
  };
}

export function checkLocalMemoryStatus(profile: HardwareProfile): LocalMemoryStatus {
  const freeRamMb = Math.floor(os.freemem() / BYTES_PER_MB);
  if (freeRamMb < profile.minFreeRamMbForLocal) {
    return {
      ok: false,
      freeRamMb,
      warning: `Low free RAM (${String(freeRamMb)} MB available, ${String(profile.minFreeRamMbForLocal)} MB recommended for ${profile.id} local inference).`,
    };
  }
  return {
    ok: true,
    freeRamMb,
  };
}

export function isModelOversizedForProfile(
  modelName: string,
  profile: HardwareProfile,
): string | null {
  const match = modelName.match(/(\d+(?:\.\d+)?)\s*b\b/i);
  if (!match?.[1]) {
    return null;
  }

  const paramBillions = Number.parseFloat(match[1]);
  if (!Number.isFinite(paramBillions)) {
    return null;
  }

  if (profile.id === 'lite' && paramBillions > 4) {
    return `Model "${modelName}" (~${String(paramBillions)}B) exceeds the Lite profile recommendation (${profile.localModelClass}). Consider a 3-4B model.`;
  }

  if (profile.id === 'standard' && paramBillions > 9) {
    return `Model "${modelName}" (~${String(paramBillions)}B) exceeds the Standard profile recommendation (${profile.localModelClass}). Consider a 7-9B model.`;
  }

  return null;
}
