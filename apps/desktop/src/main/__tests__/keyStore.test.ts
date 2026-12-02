import { describe, expect, it } from 'vitest';
import { KeyStore } from '../providers/keyStore.js';

describe('KeyStore', () => {
  it('stores, checks, retrieves, and deletes keys without exposing them in status', () => {
    const store = new KeyStore();

    expect(store.hasKey('gemini')).toBe(false);
    expect(store.getKeyForMainProcess('gemini')).toBeNull();

    store.setKey('gemini', 'super-secret-api-key');
    expect(store.hasKey('gemini')).toBe(true);
    expect(store.getKeyForMainProcess('gemini')).toBe('super-secret-api-key');

    const status = store.getKeyStatus(['gemini', 'groq']);
    expect(status).toEqual({
      gemini: true,
      groq: false,
    });
    expect(typeof status.gemini).toBe('boolean');
    expect(JSON.stringify(status)).not.toContain('super-secret-api-key');

    store.deleteKey('gemini');
    expect(store.hasKey('gemini')).toBe(false);
    expect(store.getKeyForMainProcess('gemini')).toBeNull();
  });

  it('rejects empty keys', () => {
    const store = new KeyStore();
    expect(() => {
      store.setKey('gemini', '   ');
    }).toThrow();
  });
});
