import os from 'node:os';

export interface EmbeddingClientOptions {
  minFreeRamMbForEmbeddings: number;
  modelId?: string;
  getFreeRamMb?: () => number;
}

type FeatureExtractionPipeline = (
  text: string,
  options: { pooling: 'mean'; normalize: true },
) => Promise<{ data: Float32Array | number[] }>;

const DEFAULT_MODEL_ID = 'Xenova/all-MiniLM-L6-v2';

function cosineSimilarity(a: Float32Array | number[], b: Float32Array | number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i += 1) {
    const va = a[i] ?? 0;
    const vb = b[i] ?? 0;
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

export class EmbeddingClient {
  private readonly minFreeRamMb: number;
  private readonly modelId: string;
  private readonly getFreeRamMb: () => number;
  private extractor: FeatureExtractionPipeline | null = null;
  private loadFailed = false;

  constructor(options: EmbeddingClientOptions) {
    this.minFreeRamMb = options.minFreeRamMbForEmbeddings;
    this.modelId = options.modelId ?? DEFAULT_MODEL_ID;
    this.getFreeRamMb = options.getFreeRamMb ?? (() => Math.floor(os.freemem() / (1024 * 1024)));
  }

  private async ensureLoaded(): Promise<FeatureExtractionPipeline | null> {
    if (this.extractor) return this.extractor;
    if (this.loadFailed) return null;

    const freeRamMb = this.getFreeRamMb();
    if (freeRamMb < this.minFreeRamMb) {
      return null;
    }

    try {
      const moduleName = '@huggingface/transformers';
      const transformers = (await import(/* @vite-ignore */ moduleName)) as {
        pipeline: (
          task: string,
          model: string,
          opts?: { quantized?: boolean },
        ) => Promise<FeatureExtractionPipeline>;
      };
      this.extractor = await transformers.pipeline('feature-extraction', this.modelId, {
        quantized: true,
      });
      return this.extractor;
    } catch {
      this.loadFailed = true;
      return null;
    }
  }

  async computeSimilarity(a: string, b: string): Promise<number | null> {
    const extractor = await this.ensureLoaded();
    if (!extractor) return null;

    try {
      const [embA, embB] = await Promise.all([
        extractor(a, { pooling: 'mean', normalize: true }),
        extractor(b, { pooling: 'mean', normalize: true }),
      ]);
      return cosineSimilarity(embA.data, embB.data);
    } catch {
      return null;
    }
  }
}
