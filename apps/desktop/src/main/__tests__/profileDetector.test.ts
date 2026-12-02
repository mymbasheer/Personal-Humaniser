import os from 'node:os';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  checkLocalMemoryStatus,
  detectHardwareProfile,
  isModelOversizedForProfile,
  loadHardwareProfiles,
} from '../hardware/profileDetector.js';

vi.mock('electron', () => ({
  app: {
    getAppPath: () => process.cwd(),
    getGPUInfo: vi.fn().mockResolvedValue({ gpuDevice: [{ vendorId: 1 }] }),
  },
}));

const GB = 1024 * 1024 * 1024;
const MB = 1024 * 1024;

describe('profileDetector', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('selects lite profile when total RAM is 8 GB', async () => {
    vi.spyOn(os, 'totalmem').mockReturnValue(8 * GB);
    vi.spyOn(os, 'freemem').mockReturnValue(4 * GB);
    vi.spyOn(os, 'cpus').mockReturnValue([
      { model: 'Test CPU', speed: 2400, times: { user: 0, nice: 0, sys: 0, idle: 0, irq: 0 } },
    ]);

    const detected = await detectHardwareProfile();
    expect(detected.profile.id).toBe('lite');
    expect(detected.overridden).toBe(false);
    expect(detected.cpuModel).toBe('Test CPU');
    expect(detected.cpuCores).toBe(1);
  });

  it('selects standard profile when total RAM is 16 GB', async () => {
    vi.spyOn(os, 'totalmem').mockReturnValue(16 * GB);
    vi.spyOn(os, 'freemem').mockReturnValue(8 * GB);
    vi.spyOn(os, 'cpus').mockReturnValue([
      { model: 'Test CPU', speed: 3200, times: { user: 0, nice: 0, sys: 0, idle: 0, irq: 0 } },
      { model: 'Test CPU', speed: 3200, times: { user: 0, nice: 0, sys: 0, idle: 0, irq: 0 } },
    ]);

    const detected = await detectHardwareProfile();
    expect(detected.profile.id).toBe('standard');
    expect(detected.overridden).toBe(false);
    expect(detected.cpuCores).toBe(2);
  });

  it('supports user override of hardware profile', async () => {
    vi.spyOn(os, 'totalmem').mockReturnValue(16 * GB);
    vi.spyOn(os, 'freemem').mockReturnValue(8 * GB);

    const detected = await detectHardwareProfile('lite');
    expect(detected.profile.id).toBe('lite');
    expect(detected.overridden).toBe(true);
  });

  it('returns warning when free RAM is below minFreeRamMbForLocal', () => {
    const profiles = loadHardwareProfiles();
    vi.spyOn(os, 'freemem').mockReturnValue(1000 * MB);

    const status = checkLocalMemoryStatus(profiles.lite);
    expect(status.ok).toBe(false);
    expect(status.freeRamMb).toBe(1000);
    expect(status.warning).toContain('Low free RAM');
  });

  it('returns ok when free RAM meets minFreeRamMbForLocal', () => {
    const profiles = loadHardwareProfiles();
    vi.spyOn(os, 'freemem').mockReturnValue(6000 * MB);

    const status = checkLocalMemoryStatus(profiles.standard);
    expect(status.ok).toBe(true);
    expect(status.warning).toBeUndefined();
  });

  it('detects oversized models for lite and standard profiles', () => {
    const profiles = loadHardwareProfiles();

    expect(isModelOversizedForProfile('llama3.2:3b', profiles.lite)).toBeNull();
    expect(isModelOversizedForProfile('llama3.1:8b', profiles.lite)).toContain('Lite');
    expect(isModelOversizedForProfile('qwen2.5:7b', profiles.standard)).toBeNull();
    expect(isModelOversizedForProfile('qwen2.5:14b', profiles.standard)).toContain('Standard');
    expect(isModelOversizedForProfile('llama3.3:70b', profiles.standard)).toContain('Standard');
  });
});
