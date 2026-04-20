# Stitch

Desktop travel assistant: chat-first UI with inline cards and itinerary context (see plan).

## Requirements

- [Rust](https://rustup.rs/) (stable)
- Node.js 20+ and npm

## View in the browser while you build (recommended for UI work)

Use **Vite only** so Chrome, Safari, or Cursor’s simple browser can load the app. **Leave this terminal open** while you work.

From the repo root:

```bash
cd "/Volumes/KYE SSD 2023/STITCH"
npm install
npm run dev:browser
```

Then open **http://localhost:1420/** (or use “Simple Browser” in the editor).

`dev:browser` is the same as `dev:ui` — a clearer name. Do **not** run `npm run dev` (Tauri) in another terminal at the same time: both need port **1420** and will conflict.

**Limitation:** Browser mode does not run Tauri-specific APIs (`@tauri-apps/api` `invoke`, etc.). For full desktop behavior, use `npm run dev` in its own session when you need the native window.

### Stuck terminal, Ctrl+C does nothing, or “port in use”

You probably still have **Vite** or **stitch-desktop** running on port **1420**. From the repo root:

```bash
npm run kill:dev
```

Or manually in **Terminal.app** (outside Cursor if the editor terminal is wedged):

```bash
lsof -nP -iTCP:1420 -sTCP:LISTEN
kill -9 <PID_FROM_FIRST_COLUMN>
```

Then close the dead terminal tab in Cursor (trash icon) and open a **new** terminal.

**Important:** If your log showed `cargo run` and `Running target/debug/stitch-desktop`, you were on **`npm run dev` (Tauri)**, not browser-only. For “just show me the app in Chrome,” use **`npm run dev:browser` only** — no Rust step, usually easier to stop with Ctrl+C.

---

## Commands

From the repository root (`/Volumes/KYE SSD 2023/STITCH`):

```bash
npm install
npm run dev
```

| Command | Description |
|--------|-------------|
| `npm install` | Install all workspace dependencies |
| `npm run dev` | **Desktop:** Tauri opens the Stitch window (starts Vite on port 1420 automatically) |
| `npm run dev:ui` / `npm run dev:browser` | **Browser:** Vite only at http://localhost:1420 (no Tauri window) |
| `npm run build` | Production web assets (`tsc` + `vite build`) |
| `npm run tauri build` | Full desktop app bundle |
| `npm run lint` | ESLint (`apps/desktop`) |
| `npm run typecheck` | TypeScript check, no emit (`apps/desktop`) |
| `npm run kill:dev` | Force-stop Vite / `stitch-desktop` on port 1420 when a session is stuck |

`dev:ui` is run internally by Tauri as `beforeDevCommand`; run it manually only when you want the browser without a native window.

## Layout

- `apps/desktop` — Tauri 2 + React + TypeScript + Vite + Tailwind
- `packages/shared` — shared types and constants for UI and future MCP mappers
- `fixtures/` — scripted sessions (JSON/TS) for demos

## Session Persistence (v1 JSON)

- Tauri commands are implemented in Rust: `save_session`, `load_session`, `list_sessions`.
- React wrappers expose typed functions: `saveSession`, `loadSession`, `listSessions` in `apps/desktop/src/persistence/sessionStore.ts`.
- Loaded data is validated on the frontend with shared schemas (`parseSession`, `messageSchema`).
- Storage format is JSON (no SQLite yet, no network sync).

### macOS file location

Sessions are saved under:

`~/Library/Application Support/com.stitch.desktop/sessions/`

Each session is a JSON file named from the session id (sanitized).

## Brand

User-facing name is **Stitch** only (no “Conductor” in product copy).

## Security

See `docs/security-checklist.md` for MVP hardening status (capabilities, IPC validation, CSP, and future VPS requirements).
