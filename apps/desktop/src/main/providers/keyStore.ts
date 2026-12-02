export interface KeyCipher {
  isAvailable(): boolean;
  encrypt(plainText: string): string;
  decrypt(cipherText: string): string;
}

export interface KeyBackingStore {
  get(key: string): string | undefined;
  set(key: string, value: string): void;
  delete(key: string): void;
  has(key: string): boolean;
}

class InMemoryBackingStore implements KeyBackingStore {
  private readonly data = new Map<string, string>();

  get(key: string): string | undefined {
    return this.data.get(key);
  }

  set(key: string, value: string): void {
    this.data.set(key, value);
  }

  delete(key: string): void {
    this.data.delete(key);
  }

  has(key: string): boolean {
    return this.data.has(key);
  }
}

class Base64TestCipher implements KeyCipher {
  isAvailable(): boolean {
    return true;
  }

  encrypt(plainText: string): string {
    return Buffer.from(plainText, 'utf8').toString('base64');
  }

  decrypt(cipherText: string): string {
    return Buffer.from(cipherText, 'base64').toString('utf8');
  }
}

export class KeyStore {
  private readonly store: KeyBackingStore;
  private readonly cipher: KeyCipher;

  constructor(options?: { store?: KeyBackingStore; cipher?: KeyCipher }) {
    this.store = options?.store ?? new InMemoryBackingStore();
    this.cipher = options?.cipher ?? new Base64TestCipher();
  }

  setKey(providerId: string, secret: string): void {
    const trimmed = secret.trim();
    if (!trimmed) {
      throw new Error(`API key for ${providerId} cannot be empty`);
    }
    if (!this.cipher.isAvailable()) {
      throw new Error('OS credential encryption (safeStorage) is not available');
    }
    const encrypted = this.cipher.encrypt(trimmed);
    this.store.set(providerId, encrypted);
  }

  deleteKey(providerId: string): void {
    this.store.delete(providerId);
  }

  hasKey(providerId: string): boolean {
    return this.store.has(providerId);
  }

  getKeyForMainProcess(providerId: string): string | null {
    const encrypted = this.store.get(providerId);
    if (!encrypted) {
      return null;
    }
    if (!this.cipher.isAvailable()) {
      return null;
    }
    try {
      return this.cipher.decrypt(encrypted);
    } catch {
      return null;
    }
  }

  getKeyStatus(providerIds: string[]): Record<string, boolean> {
    const status: Record<string, boolean> = {};
    for (const id of providerIds) {
      status[id] = this.hasKey(id);
    }
    return status;
  }
}

function createElectronKeyStore(): KeyStore {
  if (process.env.VITEST) {
    return new KeyStore();
  }

  try {
    // Dynamic require so Vitest / non-Electron environments do not fail on import
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { safeStorage } = require('electron') as typeof import('electron');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod: unknown = require('electron-store');
    type StoreType = typeof import('electron-store');
    const StoreCtor = ((mod as { default?: StoreType }).default ?? mod) as StoreType;

    const electronStore = new StoreCtor<Record<string, string>>({
      name: 'provider-keys',
    });

    const backingStore: KeyBackingStore = {
      get: (key) => electronStore.get(key),
      set: (key, value) => {
        electronStore.set(key, value);
      },
      delete: (key) => {
        electronStore.delete(key);
      },
      has: (key) => electronStore.has(key),
    };

    const cipher: KeyCipher = {
      isAvailable: () => safeStorage.isEncryptionAvailable(),
      encrypt: (plainText) => safeStorage.encryptString(plainText).toString('base64'),
      decrypt: (cipherText) =>
        safeStorage.decryptString(Buffer.from(cipherText, 'base64')),
    };

    return new KeyStore({ store: backingStore, cipher });
  } catch {
    return new KeyStore();
  }
}

let _defaultKeyStore: KeyStore | null = null;

export function getDefaultKeyStore(): KeyStore {
  if (!_defaultKeyStore) {
    _defaultKeyStore = createElectronKeyStore();
  }
  return _defaultKeyStore;
}

export function setKey(providerId: string, secret: string): void {
  getDefaultKeyStore().setKey(providerId, secret);
}

export function deleteKey(providerId: string): void {
  getDefaultKeyStore().deleteKey(providerId);
}

export function hasKey(providerId: string): boolean {
  return getDefaultKeyStore().hasKey(providerId);
}

export function getKeyForMainProcess(providerId: string): string | null {
  return getDefaultKeyStore().getKeyForMainProcess(providerId);
}

export function getKeyStatus(providerIds: string[]): Record<string, boolean> {
  return getDefaultKeyStore().getKeyStatus(providerIds);
}
