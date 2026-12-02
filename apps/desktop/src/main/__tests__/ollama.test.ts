import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  OllamaProvider,
  checkOllamaRunning,
  pullModel,
  type OllamaPullProgress,
} from '../local/ollama.js';

describe('ollama client & provider', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('checkOllamaRunning returns running=true and models from /api/tags', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ models: [{ name: 'llama3.2:3b', size: 1234 }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const status = await checkOllamaRunning();
    expect(status.running).toBe(true);
    expect(status.models).toHaveLength(1);
    expect(status.models[0]?.name).toBe('llama3.2:3b');
    expect(fetchMock).toHaveBeenCalledWith(
      'http://127.0.0.1:11434/api/tags',
      expect.objectContaining({ method: 'GET' }),
    );
  });

  it('checkOllamaRunning returns running=false when fetch fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('ECONNREFUSED')));

    const status = await checkOllamaRunning();
    expect(status).toEqual({ running: false, models: [] });
  });

  it('OllamaProvider sends num_ctx, keep_alive and computes tokensPerSec', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          model: 'llama3.2:3b',
          message: { role: 'assistant', content: 'Hello there' },
          prompt_eval_count: 10,
          eval_count: 50,
          eval_duration: 2_000_000_000, // 2 seconds -> 25 tok/s
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const provider = new OllamaProvider({
      getProfile: () => ({ ollamaNumCtx: 4096, ollamaKeepAlive: '0' }),
    });

    const res = await provider.call({
      messages: [{ role: 'user', content: 'Hi' }],
      temperature: 0.3,
      maxTokens: 128,
    });

    expect(res.text).toBe('Hello there');
    expect(res.providerId).toBe('ollama');
    expect(res.tokensPerSec).toBeCloseTo(25, 2);

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as {
      keep_alive: number | string;
      options: { num_ctx: number; num_predict: number; temperature: number };
    };
    expect(body.keep_alive).toBe(0);
    expect(body.options.num_ctx).toBe(4096);
    expect(body.options.num_predict).toBe(128);
    expect(body.options.temperature).toBe(0.3);
  });

  it('pullModel streams NDJSON progress updates', async () => {
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode('{"status":"pulling manifest"}\n'));
        controller.enqueue(
          encoder.encode('{"status":"downloading","completed":50,"total":100}\n'),
        );
        controller.enqueue(encoder.encode('{"status":"success"}\n'));
        controller.close();
      },
    });

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(stream, { status: 200 })),
    );

    const events: OllamaPullProgress[] = [];
    await pullModel('llama3.2:3b', (p) => events.push(p));

    expect(events).toEqual([
      { status: 'pulling manifest', completed: undefined, total: undefined },
      { status: 'downloading', completed: 50, total: 100 },
      { status: 'success', completed: undefined, total: undefined },
    ]);
  });
});
