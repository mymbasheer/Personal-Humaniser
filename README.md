# Humaniser

A privacy-first, hybrid local/cloud desktop writing assistant built with Electron, React, and TypeScript. Humaniser refines AI-assisted or stiff prose into natural, readable writing while preserving meaning, facts, and citations.

## Workspace Structure

- `apps/desktop` — Electron + React + Tailwind desktop application
- `packages/core` — Shared types, configuration schemas, and rewriting pipeline
- `eval` — Evaluation harness and datasets
- `config` — Provider, hardware profile, and stock-phrase configurations

## Scripts

```bash
npm run dev        # Start the desktop app in development mode
npm run build      # Build core package and desktop app
npm run dist       # Build distributable desktop packages
npm run eval       # Run evaluation suite
npm run test       # Run Vitest unit tests
npm run lint       # Run ESLint across the workspace
npm run typecheck  # Typecheck all workspaces
```

## Per-Machine Usage Notes

- **8 GB machines (Lite profile)**: Cloud-first default, ~3-4B Q4 local model, `keep_alive: 0`, close heavy browser tabs for local mode, and keep local documents under ~1,500 words.
- **16 GB machine (Standard profile)**: Local-first with ~7-9B Q4 model, `keep_alive: 5m`, and cloud fallback.
- **Syncing machines**: Use Export/Import settings JSON (excludes API keys); enter API keys once per machine.
- **Privacy**: Cloud providers see your text; use `Local only` mode for private text.
