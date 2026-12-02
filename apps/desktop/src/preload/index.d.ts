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

export type Tone = 'casual' | 'neutral' | 'professional' | 'academic';
export type Strength = 'light' | 'balanced' | 'strong';
export type RoutingMode = 'cloud_first' | 'local_first' | 'local_only';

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

export interface HumanizeRunPayload {
  text: string;
  tone: Tone;
  strength: Strength;
  routingMode: RoutingMode;
  styleSample?: string;
  protectList?: string[];
  localOnly?: boolean;
}

export interface HumanizeRetryPayload {
  paragraphIndex: number;
  original: string;
  tone: Tone;
  strength: Strength;
  routingMode: RoutingMode;
  styleSample?: string;
  protectList?: string[];
  localOnly?: boolean;
}

export interface HumanizeProgressEvent {
  completed: number;
  total: number;
  paragraphIndex: number;
  status: 'ok' | 'flagged';
}

export interface MeaningCheckResult {
  passed: boolean;
  method: 'embeddings' | 'lexical';
  score: number;
  reason?: string;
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

export interface HistoryEntry {
  id: string;
  timestamp: number;
  route: string;
  tone: Tone;
  strength: Strength;
  routingMode: RoutingMode;
  input: string;
  output: string;
  qualityReport: PipelineQualityReport;
}

export interface HumanizerBridge {
  ping: (message?: string) => Promise<PingResult>;
  getInfo: () => Promise<AppInfo>;
  setKey: (providerId: string, secret: string) => Promise<{ ok: boolean }>;
  deleteKey: (providerId: string) => Promise<{ ok: boolean }>;
  getKeyStatus: (providerIds?: string[]) => Promise<Record<string, boolean>>;
  testProvider: (providerId: string) => Promise<ProviderTestResult>;
  getOllamaStatus: () => Promise<OllamaStatusResult>;
  startOllama: () => Promise<OllamaStartResult>;
  pullOllamaModel: (modelName: string) => Promise<{ ok: boolean }>;
  onOllamaPullProgress: (callback: (progress: OllamaPullProgressEvent) => void) => () => void;
  getHardwareProfile: (override?: HardwareProfileId) => Promise<DetectedHardwareProfile>;
  checkLocalMemory: (override?: HardwareProfileId) => Promise<LocalMemoryStatus>;
  runHumanize: (payload: HumanizeRunPayload) => Promise<PipelineResponse>;
  cancelHumanize: () => Promise<{ cancelled: boolean }>;
  retryParagraph: (payload: HumanizeRetryPayload) => Promise<{ paragraph: PipelineParagraphReport | null }>;
  onHumanizeProgress: (callback: (progress: HumanizeProgressEvent) => void) => () => void;
  getSettings: () => Promise<AppSettings>;
  saveSettings: (partial: Partial<AppSettings>) => Promise<AppSettings>;
  exportSettings: () => Promise<{ json: string }>;
  importSettings: (json: string) => Promise<AppSettings>;
  listHistory: () => Promise<HistoryEntry[]>;
  clearHistory: () => Promise<{ ok: boolean }>;
}

declare global {
  interface Window {
    humanizer: HumanizerBridge;
  }
}
