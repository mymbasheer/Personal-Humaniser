export type Tone = 'casual' | 'neutral' | 'academic' | 'professional';

export type Strength = 'light' | 'balanced' | 'strong';

export type RoutingMode = 'local_first' | 'cloud_first' | 'local_only' | 'cloud_only';

export type HardwareProfileId = 'lite' | 'standard';

export interface ProviderConfig {
  id: string;
  name: string;
  enabled: boolean;
  kind: 'cloud' | 'local';
  priority: number;
  model: string;
  maxInputTokens: number;
  maxOutputTokens: number;
  requestsPerMin: number;
  requestsPerDay: number;
  notes?: string;
}

export interface HardwareProfileConfig {
  id: HardwareProfileId;
  maxRamGb?: number;
  minRamGb?: number;
  defaultRouting: RoutingMode;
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

export interface StockPhraseRule {
  phrase: string;
  action: 'replace' | 'remove';
  replacements: string[];
}

export interface Scorer {
  name: string;
  score(text: string): number;
}

export interface QualityReport {
  naturalness: number;
  meaningPreservation: number;
  readability: number;
  stockPhraseCount: number;
  flaggedPhrases: string[];
  passed: boolean;
}

export interface ParagraphResult {
  index: number;
  original: string;
  rewritten: string;
  providerId: string;
  model: string;
  quality: QualityReport;
  durationMs: number;
}

export interface RewriteRequest {
  text: string;
  tone: Tone;
  strength: Strength;
  routing: RoutingMode;
  hardwareProfile: HardwareProfileId;
  preserveCitations?: boolean;
  preserveFormatting?: boolean;
}

export interface RewriteResponse {
  original: string;
  rewritten: string;
  paragraphs: ParagraphResult[];
  overallQuality: QualityReport;
  totalDurationMs: number;
}
