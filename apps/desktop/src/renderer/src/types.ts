export type HardwareProfileId = 'lite' | 'standard';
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

export interface OllamaPullProgressEvent {
  modelName: string;
  status: string;
  completed?: number;
  total?: number;
}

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
