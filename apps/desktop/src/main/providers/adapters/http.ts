import { AuthError, ProviderServerError, RateLimitError, TimeoutError } from '../types.js';

const DEFAULT_TIMEOUT_MS = 30_000;

export function parseRetryAfterMs(headerValue: string | null): number | undefined {
  if (!headerValue) {
    return undefined;
  }
  const trimmed = headerValue.trim();
  const seconds = Number(trimmed);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.ceil(seconds * 1000);
  }
  const dateMs = Date.parse(trimmed);
  if (!Number.isNaN(dateMs)) {
    const diff = dateMs - Date.now();
    return diff > 0 ? diff : 0;
  }
  return undefined;
}

export function mapHttpStatusToError(
  status: number,
  retryAfterHeader: string | null,
  providerId: string,
): Error {
  if (status === 401 || status === 403) {
    return new AuthError(`Authentication failed for provider ${providerId} (HTTP ${String(status)})`, {
      status,
      providerId,
    });
  }
  if (status === 429) {
    const retryAfterMs = parseRetryAfterMs(retryAfterHeader);
    return new RateLimitError(`Rate limit exceeded for provider ${providerId} (HTTP 429)`, {
      retryAfterMs,
      providerId,
    });
  }
  return new ProviderServerError(`Provider ${providerId} returned HTTP ${String(status)}`, {
    status,
    providerId,
  });
}

export async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  options: { providerId: string; timeoutMs?: number; signal?: AbortSignal },
): Promise<Response> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const controller = new AbortController();
  const timeoutState = { timedOut: false };

  const onExternalAbort = (): void => {
    controller.abort(options.signal?.reason);
  };

  if (options.signal) {
    if (options.signal.aborted) {
      controller.abort(options.signal.reason);
    } else {
      options.signal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timer = setTimeout(() => {
    timeoutState.timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const response = await fetch(url, {
      ...init,
      signal: controller.signal,
    });

    if (!response.ok) {
      throw mapHttpStatusToError(
        response.status,
        response.headers.get('retry-after'),
        options.providerId,
      );
    }

    return response;
  } catch (err) {
    if (timeoutState.timedOut) {
      throw new TimeoutError(
        `Request to ${options.providerId} timed out after ${String(timeoutMs)}ms`,
        {
          providerId: options.providerId,
          timeoutMs,
        },
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', onExternalAbort);
  }
}
