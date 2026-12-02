import { contextBridge, ipcRenderer } from 'electron';

export interface PingResult {
  ok: boolean;
  echo: string;
  timestamp: number;
}

export interface AppInfo {
  name: string;
  version: string;
  electron: string;
  chrome: string;
  node: string;
  platform: string;
}

export interface ProviderTestResult {
  ok: boolean;
  latencyMs?: number;
  error?: string;
}

export interface OllamaModelInfo {
  name: string;
  size?: number;
  digest?: string;
  modified_at?: string;
  details?: Record<string, unknown>;
}

export interface OllamaStatusResult {
  running: boolean;
  models: OllamaModelInfo[];
}

export interface OllamaStartResult {
  started: boolean;
  error?: string;
}

export interface OllamaPullProgressEvent {
  modelName: string;
  status: string;
  completed?: number;
  total?: number;
}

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

const humanizerApi = {
  ping: (message?: string): Promise<PingResult> =>
    ipcRenderer.invoke('app:ping', message !== undefined ? { message } : undefined),
  getInfo: (): Promise<AppInfo> => ipcRenderer.invoke('app:getInfo'),
  setKey: (providerId: string, secret: string): Promise<{ ok: boolean }> =>
    ipcRenderer.invoke('keys:set', { providerId, secret }),
  deleteKey: (providerId: string): Promise<{ ok: boolean }> =>
    ipcRenderer.invoke('keys:delete', { providerId }),
  getKeyStatus: (providerIds?: string[]): Promise<Record<string, boolean>> =>
    ipcRenderer.invoke('keys:status', providerIds ? { providerIds } : undefined),
  testProvider: (providerId: string): Promise<ProviderTestResult> =>
    ipcRenderer.invoke('providers:test', { providerId }),
  getOllamaStatus: (): Promise<OllamaStatusResult> => ipcRenderer.invoke('ollama:status'),
  startOllama: (): Promise<OllamaStartResult> => ipcRenderer.invoke('ollama:start'),
  pullOllamaModel: (modelName: string): Promise<{ ok: boolean }> =>
    ipcRenderer.invoke('ollama:pull', { modelName }),
  onOllamaPullProgress: (callback: (progress: OllamaPullProgressEvent) => void): (() => void) => {
    const listener = (_event: unknown, payload: OllamaPullProgressEvent): void => {
      callback(payload);
    };
    ipcRenderer.on('ollama:pullProgress', listener);
    return () => {
      ipcRenderer.removeListener('ollama:pullProgress', listener);
    };
  },
  getHardwareProfile: (override?: HardwareProfileId): Promise<DetectedHardwareProfile> =>
    ipcRenderer.invoke('hardware:getProfile', override ? { override } : undefined),
  checkLocalMemory: (override?: HardwareProfileId): Promise<LocalMemoryStatus> =>
    ipcRenderer.invoke('hardware:checkMemory', override ? { override } : undefined),
  runHumanize: (payload: unknown): Promise<unknown> =>
    ipcRenderer.invoke('humanize:run', payload),
  cancelHumanize: (): Promise<{ cancelled: boolean }> =>
    ipcRenderer.invoke('humanize:cancel'),
  retryParagraph: (payload: unknown): Promise<unknown> =>
    ipcRenderer.invoke('humanize:retryParagraph', payload),
  onHumanizeProgress: (callback: (progress: unknown) => void): (() => void) => {
    const listener = (_event: unknown, payload: unknown): void => {
      callback(payload);
    };
    ipcRenderer.on('humanize:progress', listener);
    return () => {
      ipcRenderer.removeListener('humanize:progress', listener);
    };
  },
  getSettings: (): Promise<unknown> => ipcRenderer.invoke('settings:get'),
  saveSettings: (partial: unknown): Promise<unknown> =>
    ipcRenderer.invoke('settings:save', partial),
  exportSettings: (): Promise<{ json: string }> => ipcRenderer.invoke('settings:export'),
  importSettings: (json: string): Promise<unknown> =>
    ipcRenderer.invoke('settings:import', { json }),
  listHistory: (): Promise<unknown[]> => ipcRenderer.invoke('history:list'),
  clearHistory: (): Promise<{ ok: boolean }> => ipcRenderer.invoke('history:clear'),
};

contextBridge.exposeInMainWorld('humanizer', humanizerApi);
