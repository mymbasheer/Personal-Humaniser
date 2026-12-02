import {
  Cpu,
  Download,
  HardDrive,
  Play,
  RefreshCw,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import { useState, type ReactElement } from 'react';
import type { HardwareProfileId, RoutingMode } from '../types.js';
import { useAppStore } from '../store/useAppStore.js';

const CLOUD_PROVIDERS = [
  { id: 'gemini', label: 'Google Gemini' },
  { id: 'groq', label: 'Groq' },
  { id: 'openrouter', label: 'OpenRouter' },
  { id: 'cloudflare', label: 'Cloudflare Workers AI' },
  { id: 'mistral', label: 'Mistral' },
];

export function SettingsView(): ReactElement {
  const {
    settings,
    keyStatus,
    hardwareProfile,
    ollamaStatus,
    ollamaPullProgress,
    saveSettings,
    refreshKeyStatus,
    refreshHardwareProfile,
    refreshOllamaStatus,
  } = useAppStore();

  const [keyInputs, setKeyInputs] = useState<Record<string, string>>({});
  const [testResults, setTestResults] = useState<Record<string, string>>({});
  const [pullModelName, setPullModelName] = useState('llama3.2:3b');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  if (!settings) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
        Loading settings...
      </div>
    );
  }

  const saveProviderKey = async (providerId: string, secret: string): Promise<void> => {
    await window.humanizer.setKey(providerId, secret);
    setKeyInputs((prev) => ({ ...prev, [providerId]: '' }));
    await refreshKeyStatus();
  };

  const handleSaveKey = async (providerId: string): Promise<void> => {
    const secret = keyInputs[providerId]?.trim();
    if (!secret) return;
    try {
      await saveProviderKey(providerId, secret);
      setTestResults((prev) => ({ ...prev, [providerId]: 'Key saved' }));
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      setTestResults((prev) => ({ ...prev, [providerId]: `Failed: ${message}` }));
    }
  };

  const handleDeleteKey = async (providerId: string): Promise<void> => {
    try {
      await window.humanizer.deleteKey(providerId);
      await refreshKeyStatus();
      setTestResults((prev) => ({ ...prev, [providerId]: 'Key removed' }));
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      setTestResults((prev) => ({ ...prev, [providerId]: `Failed: ${message}` }));
    }
  };

  const handleTestProvider = async (providerId: string): Promise<void> => {
    setTestResults((prev) => ({ ...prev, [providerId]: 'Testing...' }));
    try {
      const pendingSecret = keyInputs[providerId]?.trim();
      if (pendingSecret) {
        await saveProviderKey(providerId, pendingSecret);
      }
      const res = await window.humanizer.testProvider(providerId);
      setTestResults((prev) => ({
        ...prev,
        [providerId]: res.ok
          ? `OK (${String(res.latencyMs ?? 0)}ms)`
          : `Failed: ${res.error ?? 'Unknown error'}`,
      }));
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      setTestResults((prev) => ({ ...prev, [providerId]: `Failed: ${message}` }));
    }
  };

  const handleStartOllama = async (): Promise<void> => {
    const res = await window.humanizer.startOllama();
    setStatusMessage(res.started ? 'Ollama started.' : `Ollama start failed: ${res.error ?? ''}`);
    await refreshOllamaStatus();
  };

  const handlePullOllama = async (): Promise<void> => {
    if (!pullModelName.trim()) return;
    setStatusMessage(`Downloading ${pullModelName}...`);
    await window.humanizer.pullOllamaModel(pullModelName.trim());
    await refreshOllamaStatus();
    setStatusMessage(`Model ${pullModelName} ready.`);
  };

  const handleExportSettings = async (): Promise<void> => {
    const { json } = await window.humanizer.exportSettings();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'humaniser-settings.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportSettings = async (file: File): Promise<void> => {
    const text = await file.text();
    await window.humanizer.importSettings(text);
    const updated = await window.humanizer.getSettings();
    await saveSettings(updated);
    setStatusMessage('Settings imported (API keys excluded).');
  };

  const pullPercent =
    ollamaPullProgress?.total && ollamaPullProgress.completed
      ? Math.round((ollamaPullProgress.completed / ollamaPullProgress.total) * 100)
      : null;

  return (
    <div className="space-y-6">
      {/* Privacy Note */}
      <div
        role="note"
        className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200"
      >
        <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
        <div>
          <div className="font-semibold">Privacy Notice</div>
          <p className="mt-0.5 text-xs leading-relaxed">
            Free cloud providers may process your text. Use Local only mode for private text.
          </p>
        </div>
      </div>

      {statusMessage && (
        <div
          role="status"
          className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs text-indigo-900 dark:border-indigo-900/50 dark:bg-indigo-950/30 dark:text-indigo-200"
        >
          {statusMessage}
        </div>
      )}

      {/* General & Routing */}
      <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          General &amp; Routing
        </h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <label
              htmlFor="default-routing"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400"
            >
              Default Routing
            </label>
            <select
              id="default-routing"
              value={settings.routingDefault}
              onChange={(e) =>
                void saveSettings({ routingDefault: e.target.value as RoutingMode })
              }
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="cloud_first">Cloud first</option>
              <option value="local_first">Local first</option>
              <option value="local_only">Local only</option>
            </select>
          </div>

          <div className="flex items-center justify-between rounded-lg border border-slate-200 p-3 dark:border-slate-800">
            <div>
              <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                Local Only Mode
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Block all cloud requests
              </div>
            </div>
            <input
              type="checkbox"
              aria-label="Local Only Mode"
              checked={settings.localOnly}
              onChange={(e) => void saveSettings({ localOnly: e.target.checked })}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600"
            />
          </div>

          <div>
            <label
              htmlFor="theme-select"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400"
            >
              Theme
            </label>
            <select
              id="theme-select"
              value={settings.theme}
              onChange={(e) =>
                void saveSettings({ theme: e.target.value as 'light' | 'dark' })
              }
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </div>
        </div>
      </section>

      {/* Cloud Providers & Write-Only API Keys */}
      <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Cloud Providers &amp; API Keys
          </h2>
          <a
            href="https://aistudio.google.com/apikey"
            target="_blank"
            rel="noreferrer"
            className="text-xs font-medium text-indigo-600 hover:text-indigo-500 hover:underline dark:text-indigo-400 dark:hover:text-indigo-300"
          >
            Get a free Gemini API key
          </a>
        </div>
        <div className="space-y-3">
          {CLOUD_PROVIDERS.map(({ id, label }) => {
            const cfg = settings.providers[id] ?? {
              enabled: true,
              priority: 5,
              modelId: '',
            };
            const isSet = Boolean(keyStatus[id]);
            return (
              <div
                key={id}
                className="grid grid-cols-1 items-center gap-3 rounded-lg border border-slate-200 p-3 dark:border-slate-800 lg:grid-cols-12"
              >
                <div className="flex items-center gap-2 lg:col-span-3">
                  <input
                    type="checkbox"
                    aria-label={`Enable ${label}`}
                    checked={cfg.enabled}
                    onChange={(e) =>
                      void saveSettings({
                        providers: {
                          ...settings.providers,
                          [id]: { ...cfg, enabled: e.target.checked },
                        },
                      })
                    }
                    className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                  />
                  <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    {label}
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                      isSet
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
                        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    {isSet ? 'Set' : 'Not set'}
                  </span>
                </div>

                <div className="lg:col-span-2">
                  <label className="block text-[11px] text-slate-500">Priority</label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    aria-label={`${label} priority`}
                    value={cfg.priority}
                    onChange={(e) =>
                      void saveSettings({
                        providers: {
                          ...settings.providers,
                          [id]: { ...cfg, priority: Number(e.target.value) || 1 },
                        },
                      })
                    }
                    className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>

                <div className="lg:col-span-3">
                  <label className="block text-[11px] text-slate-500">Model ID</label>
                  <input
                    type="text"
                    aria-label={`${label} model ID`}
                    value={cfg.modelId}
                    onChange={(e) =>
                      void saveSettings({
                        providers: {
                          ...settings.providers,
                          [id]: { ...cfg, modelId: e.target.value },
                        },
                      })
                    }
                    className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>

                <div className="flex items-end gap-1.5 lg:col-span-4">
                  <div className="flex-1">
                    <label className="block text-[11px] text-slate-500">
                      API Key (write-only)
                    </label>
                    <input
                      type="password"
                      placeholder={isSet ? '•••••••• (set)' : 'Enter API key'}
                      value={keyInputs[id] ?? ''}
                      onChange={(e) => { setKeyInputs((prev) => ({ ...prev, [id]: e.target.value })); }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleSaveKey(id);
                        }
                      }}
                      className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleSaveKey(id)}
                    className="rounded bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-500"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleTestProvider(id)}
                    className="rounded border border-slate-300 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Test
                  </button>
                  {isSet && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteKey(id)}
                      className="rounded border border-rose-300 px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-300"
                    >
                      Clear
                    </button>
                  )}
                </div>

                {testResults[id] && (
                  <div className="text-xs text-slate-600 dark:text-slate-400 lg:col-span-12">
                    {testResults[id]}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Ollama Local Runtime */}
      <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <HardDrive className="h-4 w-4 text-slate-500" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Local Ollama Runtime
            </h2>
            <span
              className={`rounded px-2 py-0.5 text-xs font-medium ${
                ollamaStatus?.running
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
                  : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
              }`}
            >
              {ollamaStatus?.running ? 'Running' : 'Stopped'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void refreshOllamaStatus()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
            {!ollamaStatus?.running && (
              <>
                <a
                  href="https://ollama.com/download"
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs font-medium text-indigo-600 hover:text-indigo-500 hover:underline dark:text-indigo-400 dark:hover:text-indigo-300"
                >
                  Install Ollama for Windows
                </a>
                <button
                  type="button"
                  onClick={() => void handleStartOllama()}
                  className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-500"
                >
                  <Play className="h-3.5 w-3.5" />
                  Start Ollama
                </button>
              </>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label
              htmlFor="ollama-model-select"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400"
            >
              Active Local Model
            </label>
            <select
              id="ollama-model-select"
              value={settings.providers.ollama?.modelId ?? 'llama3.2:3b'}
              onChange={(e) =>
                void saveSettings({
                  providers: {
                    ...settings.providers,
                    ollama: {
                      ...(settings.providers.ollama ?? { enabled: true, priority: 10 }),
                      modelId: e.target.value,
                    },
                  },
                })
              }
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="llama3.2:3b">llama3.2:3b</option>
              <option value="qwen2.5:3b">qwen2.5:3b</option>
              <option value="llama3.1:8b">llama3.1:8b</option>
              {(ollamaStatus?.models ?? []).map((m) => (
                <option key={m.name} value={m.name}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="ollama-pull-input"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400"
            >
              Download Model
            </label>
            <div className="mt-1 flex gap-2">
              <input
                id="ollama-pull-input"
                type="text"
                value={pullModelName}
                onChange={(e) => { setPullModelName(e.target.value); }}
                placeholder="e.g., llama3.2:3b"
                className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
              <button
                type="button"
                disabled={!ollamaStatus?.running}
                title={
                  !ollamaStatus?.running
                    ? 'Ollama must be installed and running first'
                    : undefined
                }
                onClick={() => void handlePullOllama()}
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-medium text-white hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                Download
              </button>
            </div>
            {ollamaPullProgress && (
              <div className="mt-2 space-y-1">
                <div className="flex justify-between text-[11px] text-slate-500">
                  <span>{ollamaPullProgress.status}</span>
                  {pullPercent !== null && <span>{pullPercent}%</span>}
                </div>
                {pullPercent !== null && (
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                    <div
                      className="h-full bg-indigo-600"
                      style={{ width: `${String(pullPercent)}%` }}
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Hardware Profile Card */}
      {hardwareProfile && (
        <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4 text-slate-500" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Hardware Profile
            </h2>
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs md:grid-cols-4">
            <div>
              <div className="text-slate-500">RAM</div>
              <div className="font-medium text-slate-900 dark:text-slate-100">
                {Math.round(hardwareProfile.totalRamMb / 1024)} GB total (
                {Math.round(hardwareProfile.freeRamMb / 1024)} GB free)
              </div>
            </div>
            <div>
              <div className="text-slate-500">CPU</div>
              <div className="font-medium text-slate-900 dark:text-slate-100">
                {hardwareProfile.cpuCores} cores ({hardwareProfile.cpuModel})
              </div>
            </div>
            <div>
              <div className="text-slate-500">Active Profile</div>
              <div className="font-medium uppercase text-slate-900 dark:text-slate-100">
                {hardwareProfile.profile.id}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Recommended Model Class</div>
              <div className="font-medium text-slate-900 dark:text-slate-100">
                {hardwareProfile.profile.localModelClass}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 pt-1">
            <label
              htmlFor="hw-override"
              className="text-xs font-medium text-slate-600 dark:text-slate-400"
            >
              Manual Override:
            </label>
            <select
              id="hw-override"
              value={settings.hardwareProfileOverride ?? ''}
              onChange={(e) => {
                const val = (e.target.value || null) as HardwareProfileId | null;
                void saveSettings({ hardwareProfileOverride: val });
                void refreshHardwareProfile(val ?? undefined);
              }}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="">Auto-detect</option>
              <option value="lite">Lite</option>
              <option value="standard">Standard</option>
            </select>
          </div>
        </section>
      )}

      {/* Export / Import */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Backup Settings
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Export or import preferences as JSON. API keys are never included.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleExportSettings()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" />
            Export JSON
          </button>
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">
            <Upload className="h-3.5 w-3.5" />
            Import JSON
            <input
              type="file"
              accept=".json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleImportSettings(file);
              }}
            />
          </label>
        </div>
      </section>
    </div>
  );
}
