import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const desktopRoot = resolve(__dirname, '../../..');

describe('Packaged-App Smoke Tests', () => {
  it('verifies built main, preload, and renderer artifacts exist', () => {
    expect(existsSync(join(desktopRoot, 'out/main/index.js'))).toBe(true);
    expect(existsSync(join(desktopRoot, 'out/preload/index.js'))).toBe(true);
    expect(existsSync(join(desktopRoot, 'out/renderer/index.html'))).toBe(true);
  });

  it('verifies preload exposes humanizer via contextBridge and does not expose ipcRenderer directly', () => {
    const preloadSource = readFileSync(join(desktopRoot, 'src/preload/index.ts'), 'utf8');
    const preloadBuilt = readFileSync(join(desktopRoot, 'out/preload/index.js'), 'utf8');

    expect(preloadSource).toContain("contextBridge.exposeInMainWorld('humanizer'");
    expect(preloadSource).not.toContain("exposeInMainWorld('ipcRenderer'");
    expect(preloadSource).not.toMatch(/\bipcRenderer\s*,/);

    expect(preloadBuilt).toMatch(/exposeInMainWorld\(["']humanizer["']/);
    expect(preloadBuilt).not.toMatch(/exposeInMainWorld\(["']ipcRenderer["']/);
  });

  it('verifies main enforces contextIsolation: true, nodeIntegration: false, sandbox: true', () => {
    const mainSource = readFileSync(join(desktopRoot, 'src/main/index.ts'), 'utf8');

    expect(mainSource).toContain('contextIsolation: true');
    expect(mainSource).toContain('nodeIntegration: false');
    expect(mainSource).toContain('sandbox: true');
  });
});
