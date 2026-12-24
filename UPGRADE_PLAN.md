# Resilify AI — v2 Architectural Audit & Upgrade Plan

> **Audit Scope**: Full read-only inspection of `frontend/`, `backend/`, and root config files.
> **Status**: Ready for review — no existing source files have been modified.

---

## 1. Current Tech Stack, Versions, Styling & Build Commands

### Frontend (`frontend/`)
| Category | Current Implementation |
|---|---|
| Framework | Next.js `14.2.4` (**Pages Router**, JavaScript only — no TypeScript) |
| UI Runtime | React `18.3.1`, `react-dom` `18.3.1` |
| Styling Engine | Tailwind CSS `3.4.4`, PostCSS `8.4.38`, Autoprefixer `10.4.19` (`darkMode` unconfigured; dark-only CSS vars in `src/styles/globals.css`) |
| Typography | `Inter` (300–800) & `JetBrains Mono` (400–600) — double-loaded in `_document.js` and `globals.css` |
| Data & Realtime | `axios` `^1.7.2`, `socket.io-client` `^4.7.5` |
| Installed but Unused | `zustand` `^4.5.4`, `lucide-react` `^0.396.0`, `prismjs` `^1.29.0` |
| Linting | `eslint` `^8.57.0`, `eslint-config-next` `14.2.4` (`no-console` & `no-unused-vars` warn) |
| Node Engine | `>=18.0.0` |

- **Commands (`frontend/package.json`)**:
  - `npm run dev` → `next dev` (default `http://localhost:3000`)
  - `npm run build` → `next build`
  - `npm run start` → `next start`
  - `npm run lint` → `next lint`

### Backend (`backend/`)
| Category | Current Implementation |
|---|---|
| Runtime / Modules | Node.js `>=18.0.0`, CommonJS (`src/server.js`) |
| HTTP Server | Express `^4.19.2`, `cors` `^2.8.5`, `helmet` `^7.1.0`, `morgan` `^1.10.0`, `express-validator` `^7.1.0` |
| Database / ODM | MongoDB Atlas via Mongoose `^8.4.1` |
| Auth & Crypto | `jsonwebtoken` `^9.0.2`, `bcryptjs` `^2.4.3` (cost factor 12) |
| AI / LLM Client | `openai` SDK `^4.52.7` pointed at `LLM_BASE_URL` (Ollama/LM Studio OpenAI-compatible API) |
| Realtime | `socket.io` `^4.7.5` attached to Node `http.createServer(app)` |
| Dev Tooling | `nodemon` `^3.1.4`, `dotenv` `^16.4.5` |

- **Commands (`backend/package.json`)**:
  - `npm run dev` → `nodemon src/server.js` (default `http://localhost:5000`)
  - `npm start` → `node src/server.js`
  - `npm test` → `echo "No tests configured yet" && exit 0` *(placeholder stub)*
  - `node test-webhook.js` → manual webhook smoke test

---

## 2. Existing API Routes, MongoDB Collections, 4-Stage Pipeline & Sandbox

### API Route Map (`backend/src/app.js`)
| Method | Endpoint | Auth | Handler | Notes |
|---|---|---|---|---|
| `GET` | `/api/health` | Public | Inline in `app.js` | Static `status: "operational"` (no DB/LLM probe) |
| `POST` | `/api/auth/register` | Public | `authController.register` | Validates `name`, `email`, strong `password`; returns JWT + user |
| `POST` | `/api/auth/login` | Public | `authController.login` | Verifies bcrypt hash; returns JWT + user |
| `GET` | `/api/auth/me` | Bearer | `authController.getMe` | Returns `req.user` |
| `GET` | `/api/incidents` | Bearer | `incidentController.getIncidents` | Paginated, filterable (`severity`, `status`, `search`), user-scoped |
| `POST` | `/api/incidents/analyze` | Bearer | `incidentController.analyzeIncident` | Runs full 4-stage pipeline synchronously; reads `x-socket-room` |
| `GET` | `/api/incidents/:id` | Bearer | `incidentController.getIncidentById` | Returns full single incident (user-scoped) |
| `PATCH` | `/api/incidents/:id/status` | Bearer | `incidentController.updateIncidentStatus` | Updates `OPEN \| INVESTIGATING \| RESOLVED \| IGNORED` |
| `DELETE` | `/api/incidents/:id` | Bearer | `incidentController.deleteIncident` | Deletes incident (user-scoped) |
| `POST` | `/api/incidents/:id/verify` | Bearer | `incidentController.verifyIncidentPatch` | Runs `sandboxService.runVerification(req.body.command \|\| 'npm test')` |
| `GET` | `/api/metrics` | **Public** | Inline in `metricRoutes.js` | Global counts + avg confidence across **all** users; hardcoded `HEALTHY` |
| `GET` | `/api/metrics/summary` | Bearer | Inline in `metricRoutes.js` | User-scoped totals, severity/status breakdowns, resolution rate |
| `GET` | `/api/metrics/presets` | Bearer | Inline in `metricRoutes.js` | 4 hardcoded demo stack traces (`mongo-timeout`, `jwt-expired`, etc.) |
| `POST` | `/api/webhooks` | Optional secret | `webhookController.processWebhook` | Flexible payload parsing; attaches to `userId` or first DB user; runs pipeline |

> **Orphaned file**: `backend/src/controllers/metricsController.js` uses ESM `import`/`export` inside a CommonJS app and is never imported; its logic was copy-pasted into `metricRoutes.js`.

### MongoDB Collections
1. **`users` (`backend/src/models/User.js`)**
   - `name` (String, 2–60), `email` (String, unique, lowercase), `password` (String, min 8, `select: false`, bcrypt-12 pre-save hook), `role` (`admin | developer`, default `developer`), `createdAt`, `updatedAt`.
2. **`incidents` (`backend/src/models/Incident.js`)**
   - `userId` (ObjectId → `User`, indexed), `title` (String, max 200), `serviceName` (String, max 100), `severity` (`LOW | MEDIUM | HIGH | CRITICAL`), `status` (`OPEN | INVESTIGATING | RESOLVED | IGNORED`), `rawLog`, `parsedData: { errorType (6 enums), filePath, lineNumber }`, `rootCause`, `proposedPatch`, `originalCode`, `confidenceScore` (0–100), `createdAt`, `updatedAt`.
   - Compound indexes: `{ userId: 1, createdAt: -1 }`, `{ userId: 1, status: 1 }`, `{ userId: 1, severity: 1 }`.
   - **Missing fields**: `affectedFunction`, `fixHint`, `verificationCommands`, `verificationResult`, `usedFallback`, `pipelineMetrics`.

### 4-Stage AI Pipeline (`incidentService.js` + `localAiService.js` + `agents/*.js`)
1. **Pre-check (`LLM_CHECK`)**: `checkLLMHealth()` calls `openai.models.list()` with a 5s `AbortController` against `LLM_BASE_URL` (configured for Ollama `http://localhost:11434/v1`, timeout `90000ms`, `maxRetries: 0`).
2. **Stage 1 — Log Parser (`parserAgent.js`)**: `generateCompletion()` (`temp: 0.05`, `maxTokens: 256`, input sliced to 3,000 chars) returns JSON `{ errorType, severity, filePath, lineNumber, summary }` extracted via `extractJSON()`. Falls back to 6 regex rules (`ruleBasedParse`) if offline or invalid JSON/enum.
3. **Stage 2 — Root Cause Analysis (`rcaAgent.js`)**: `generateCompletion()` (`temp: 0.1`, `maxTokens: 400`, log sliced to 2,500 chars) returns JSON `{ rootCause, affectedFunction, confidenceScore, fixHint }`. Falls back to static cause lookup (`confidenceScore: 42`).
4. **Stage 3 — Patch Synthesis (`patchAgent.js`)**: `streamCompletion()` (`temp: 0.2`, `maxTokens: 1024`, log sliced to 1,500 chars) streams tokens over Socket.IO (`agent:patch:chunk`) using `[ORIGINAL_CODE]`, `[PROPOSED_PATCH]`, `[VERIFICATION]` tags parsed via regex (`parsePatchResponse`). Falls back to a generic `.env` placeholder patch.
5. **Stage 4 — Monitoring / Persistence (`incidentService.js`)**: Saves incident via `Incident.create(...)` and emits `PERSISTENCE` done. Telemetry is queried separately via `GET /api/metrics` and `GET /api/metrics/summary`.

### Sandbox Verification (`sandboxService.js`)
- `POST /api/incidents/:id/verify` passes `req.body.command || 'npm test'` directly to `child_process.exec(command, { timeout: 10000, cwd: process.cwd() })`.
- Runs directly on the backend host (no container, temp workspace, or patch application). Because `backend/package.json`'s `npm test` always echoes a message and exits `0`, verification falsely passes and flips `incident.status` to `RESOLVED`.

---

## 3. Bugs, Silent Failure Points, Hardcoded Configs & UI/UX Bottlenecks

### Critical Backend Bugs & Security Risks
1. **Real-Time Socket.IO Streaming Completely Disconnected (Silent Failure)**
   - `backend/src/config/socket.js:25` joins sockets to `incident:${incidentId}` (`incident:room_xxx`), while `incidentService.js:40` and `localAiService.js:162` emit to `tempRoom` (`room_xxx`, without the `incident:` prefix). **Zero `agent:timeline` or `agent:patch:chunk` events ever reach the client.**
2. **Arbitrary Command Execution (RCE) & False-Positive Sandbox (`sandboxService.js`, `incidentController.js:173–180`)**
   - Unsanitized `req.body.command` is executed directly via `child_process.exec` in the backend repo directory; default `npm test` always returns exit code `0` and marks the incident `RESOLVED` without testing the proposed patch.
3. **Silent Data Loss on Strict Mongoose Schema (`Incident.js`, `incidentController.js:176`, `incidentService.js:76–92`)**
   - `incident.verificationResult = result` is silently stripped by Mongoose on `.save()` because `verificationResult` is not defined in `Incident.js`.
   - `verificationCommands`, `affectedFunction`, `fixHint`, and `usedFallback` produced by the agents are never persisted, so `console.js:132` always falls back to `["npm test"]`.
4. **LLM Client Config Drift & Ignored Parameters (`localAiService.js:21–33, 82–86, 132–136`)**
   - Hardcoded fallback URL (`https://api.groq.com/openai/v1`) and model (`llama-3.1-8b-instant`) contradict the Ollama architecture; `LLM_API_KEY` has no default (`'ollama'`), causing OpenAI SDK init failure if omitted.
   - Both `generateCompletion` and `streamCompletion` accept a `model` parameter and ignore it; `LLM_FALLBACK_MODEL` (in `.env.example`) is never used; `getModelName()` is dead code.
   - `streamCompletion` emits `{ chunk, accumulated }` on every token ($O(n^2)$ payload growth over the wire).
5. **Parser & Title Validation Bugs (`parserAgent.js:17–51`, `incidentService.js:76`, `patchAgent.js:44–56`)**
   - `SEVERITY_MAP` maps `CRITICAL -> 'HIGH'`, silently downgrading `DATABASE_TIMEOUT` and `NETWORK_DISRUPTION` in fallback mode.
   - Stack-frame regex `/at\s+.+\s+\((.+?):(\d+):\d+\)/` fails on bare frames like `at /app/src/middleware/auth.js:14:5` (used in Resilify's own presets).
   - `incidentTitle = parsedData.summary` is not truncated to the schema's `maxlength: 200`, risking Stage 4 `ValidationError` crashes.
   - `parsePatchResponse` does not strip Markdown fences (` ``` `) inside tagged blocks, and `ruleBasedPatch` outputs a hardcoded `MONGODB_URI/JWT_SECRET` hint even for OOM or SyntaxError.
6. **Input Safety, Auth & Error Gaps**
   - `incidentController.js:20–23`: unescaped `search` passed directly into MongoDB `$regex` (crash/ReDoS risk); unclamped `page`/`limit`.
   - `errorHandler.js`: Mongoose `CastError` on invalid `:id` returns 500 instead of 400/404.
   - `webhookController.js`: `WEBHOOK_SECRET` is missing from `backend/.env.example`, defaults to unauthenticated public access, uses non-constant-time `!==`, and silently falls back to `User.findOne()` even when an explicit invalid `userId` is supplied.
   - `socket.js`: no JWT verification on socket handshake.
   - `app.js` / `socket.js`: single hardcoded `FRONTEND_URL` string prevents multi-origin dev (`localhost` + `127.0.0.1`).
   - `metricsController.js`: broken ESM file left in CommonJS codebase.

### Frontend Bugs, Hardcoded Configs & UI/UX Bottlenecks
7. **Broken Diff Highlight & Naive Diff Algorithm (`CodeDiffViewer/index.js:49, 66`)**
   - Typo `bg-green-955/25` (non-existent Tailwind shade) silently drops green highlight on all added patch lines.
   - Line-by-line index comparison marks every subsequent line as changed after a single insertion/deletion; `truncate` cuts off long code lines with no horizontal scroll.
8. **Missing Diff Viewer & Persisted Verification on Detail Page (`pages/incidents/[id].js:144–180`)**
   - Renders raw `<pre>` labeled `"Proposed Patch (Phase 2: Diff View)"` instead of `CodeDiffViewer`.
   - Hardcodes `"npm test"` button, swallows errors (`catch {}`), and loses terminal output on refresh.
9. **Broken Sticky Header Z-Index & Duplicated Navigation (`pages/console.js:148`, all pages)**
   - `z-45` is not a valid Tailwind utility, so scrolled content overlaps the sticky nav.
   - `<nav>` is copy-pasted across 5 pages with a hardcoded blue `"R"` box (`public/resilify-logo.png` is unused; `/favicon.ico` referenced in `_app.js` is missing). Navigation links (`hidden md:flex`) vanish completely on mobile with no drawer/menu.
10. **Bypassed `api.js`, Timeout Clash & Missing `.env.example`**
    - Every page except `index.js` bypasses `src/services/api.js` and calls raw `axios` with `process.env.NEXT_PUBLIC_API_URL` (no fallback if `.env.local` is absent; `frontend/.env.example` does not exist).
    - Bypassing `api.js` disables 401 token-expiry redirects (e.g., `/incidents` silently shows "No incidents found" on 401). Meanwhile `api.js`'s `timeout: 10000` (10s) would abort synchronous 90s local LLM calls unless moved to SSE streaming.
    - `dashboard.js:35` calls `JSON.parse(storedUser)` unguarded — crashes if `resilify_user` is missing or malformed.
11. **React Lifecycle & Performance Issues**
    - `console.js:46–91`: `presets` fetches twice on mount (re-runs when `socketRoom` initializes); `socket.on("connect")` never fires if the socket singleton is already connected and isn't cleaned up on unmount.
    - `incidents/index.js:42`: `useEffect` missing dependencies (`search`) and double-fetches when filter changes reset `page`.
    - Duplicate Google Fonts fetch in `_document.js` + render-blocking `@import` in `globals.css`.
    - Single harsh dark theme (`#0a0f1e`) hardcoded across all JSX; hardcoded `"qwen2.5-coder"` copy in UI; no keyboard shortcuts or command palette; non-accessible clickable `<tr>` elements.

---

## 4. File-by-File Upgrade Checklist — Resilify AI v2

### Phase A — Backend SSE Streaming, Pipeline Hardening & Safe Sandbox
- [ ] `backend/.env.example` — Document `WEBHOOK_SECRET`, `ALLOWED_ORIGINS`, `SANDBOX_MODE` (`syntax` / `command`), and `LLM_PROVIDER` alongside Ollama vars.
- [ ] `backend/src/config/env.js` — Validate env vars cleanly with sensible defaults (`LLM_API_KEY=ollama`, `LLM_BASE_URL=http://localhost:11434/v1`) and warn if `WEBHOOK_SECRET` is unset.
- [ ] `backend/src/models/Incident.js` — Add `affectedFunction`, `fixHint`, `verificationCommands: [String]`, `usedFallback: Boolean`, `pipelineMetrics` (per-stage latency & model), and `verificationResult` subdocument (`command`, `mode`, `success`, `exitCode`, `stdout`, `stderr`, `duration`, `ranAt`).
- [ ] `backend/src/services/localAiService.js` — Fix Ollama defaults, honor explicit `model` arg, implement automatic failover to `LLM_FALLBACK_MODEL`, add `AbortSignal` cancellation, emit delta-only chunks (`{ delta }`), and expose `getLLMHealth()` returning `{ online, model, baseUrl, latencyMs }`.
- [ ] `backend/src/agents/parserAgent.js` — Fix `SEVERITY_MAP` (`CRITICAL -> CRITICAL`), fix bare-path stack-frame regex, pass `signal`.
- [ ] `backend/src/agents/rcaAgent.js` — Pass `signal` and return structured `affectedFunction` + `fixHint` consistently in LLM and fallback paths.
- [ ] `backend/src/agents/patchAgent.js` — Accept transport-agnostic `onDelta(delta)` callback (for SSE), strip Markdown code fences inside `[ORIGINAL_CODE]` / `[PROPOSED_PATCH]`, normalize verification commands, and make fallback patches error-type-aware.
- [ ] `backend/src/services/incidentService.js` — Refactor `runPipeline({ rawLog, serviceName, userId, onEvent, signal })` to emit typed lifecycle events (`stage:start`, `stage:complete`, `patch:delta`, `pipeline:complete`, `pipeline:error`), track stage durations, truncate `title` to 200 chars, and persist all new schema fields.
- [ ] `backend/src/services/sandboxService.js` — Replace arbitrary `child_process.exec` RCE with a safe verification engine: (1) write `proposedPatch` to an isolated `os.tmpdir()` scratch file and run syntax/AST validation (`node --check` via `execFile`, `shell: false`), plus (2) allowlisted, parameterized verification runners with strict timeout & output caps; never auto-resolve on stub commands.
- [ ] `backend/src/routes/incidentRoutes.js` & `backend/src/controllers/incidentController.js` — Add `POST /api/incidents/analyze/stream` (SSE: `text/event-stream`, `X-Accel-Buffering: no`, 15s keep-alive comments, `req.on('close')` abort wiring); escape `$regex` search input, clamp `page`/`limit`, validate verification commands, and persist `verificationResult`.
- [ ] `backend/src/app.js`, `backend/src/middleware/errorHandler.js`, `backend/src/routes/metricRoutes.js`, `backend/src/controllers/webhookController.js`, `backend/src/config/socket.js` — Support comma-separated `ALLOWED_ORIGINS`, handle Mongoose `CastError` (400), upgrade `/api/health` & `/api/metrics` with live MongoDB + Ollama status, harden webhook auth (`crypto.timingSafeEqual`), fix Socket.IO room prefix / add JWT auth (or cleanly deprecate unused socket room), and **delete** broken `backend/src/controllers/metricsController.js`.

### Phase B — Dual Eye-Friendly Theme Architecture (Midnight Slate & Morning Mist)
- [ ] `frontend/.env.example` *(new)* — Add `NEXT_PUBLIC_API_URL=http://localhost:5000/api` and `NEXT_PUBLIC_SOCKET_URL=http://localhost:5000`.
- [ ] `frontend/tailwind.config.js` — Enable `darkMode: ['class', '[data-theme="dark"]']` and define semantic tokens mapped to CSS variables (`canvas`, `surface`, `elevated`, `border-subtle`, `ink`, `ink-muted`, `sage`, `periwinkle`, `diff-add`, `diff-del`, `halo-*`).
- [ ] `frontend/src/styles/globals.css` — Replace dark-only `:root` palette with dual semantic token sets:
  - **Dark (`[data-theme="dark"]` — Midnight Slate)**: `#0E131B` canvas, `#141B26` surface, `#1B2433` elevated, `#273246` borders, `#E6ECF5` primary text, `#93A1B8` muted text, `#6BBF9E` eucalyptus-sage accent, `#8DA4EF` mist-periwinkle accent.
  - **Light (`[data-theme="light"]` — Morning Mist)**: `#F4F7FA` canvas, `#FCFDFE` surface, `#EBF0F5` elevated, `#D6DFEA` borders, `#182230` primary text, `#52627A` muted text, `#2D8A6B` eucalyptus-sage accent, `#556CD6` mist-periwinkle accent.
  - Remove duplicate Google Fonts `@import`, add theme-aware glass surfaces, dual-theme PrismJS syntax classes, and `@media (prefers-reduced-motion)` guards.
- [ ] `frontend/src/pages/_document.js` — Inject synchronous pre-hydration theme bootstrap `<script>` to prevent Dark/Light FOUC, update `<body className="bg-canvas text-ink antialiased">`, and point favicon to `/favicon.svg`.
- [ ] `frontend/src/store/useThemeStore.js` *(new)* & `frontend/src/store/useAuthStore.js` *(new)* — Implement Zustand stores for theme persistence (`dark` / `light` / `system` + `data-theme` DOM sync) and safe auth hydration/logout.

### Phase C — Adaptive Brand Identity, Glass Navigation & Command Palette
- [ ] `frontend/public/favicon.svg` *(new)* — Minimal geometric SVG icon matching `ResilifyLogo`.
- [ ] `frontend/src/components/ResilifyLogo/index.js` *(new)* — Adaptive inline SVG mark (eucalyptus-sage + mist-periwinkle geometric healing loop/shield) supporting compact icon and wordmark variants across Dark/Light modes.
- [ ] `frontend/src/components/ThemeToggle/index.js` *(new)* — Accessible Dark/Light toggle button (`lucide-react` Sun/Moon icons) synced with `useThemeStore`.
- [ ] `frontend/src/components/CommandPalette/index.js` *(new)* — Global `⌘K` / `Ctrl+K` modal with keyboard navigation (`↑`/`↓`/`Enter`/`Esc`), route jumps, theme switch, quick preset launch, and live incident search.
- [ ] `frontend/src/components/Navbar/index.js` *(new)* & `frontend/src/components/AppShell/index.js` *(new)* — Sticky glassmorphic navigation (`z-50`, responsive mobile menu, `ResilifyLogo`, active nav links, live LLM status pill, `⌘K` trigger, `ThemeToggle`, user menu) shared across all pages.
- [ ] `frontend/src/pages/_app.js` — Mount `useThemeStore` & `useAuthStore` hydration, dynamic theme-color meta, and global `CommandPalette`.

### Phase D — DeepMind-Inspired Cursor-Reactive Hero & Marketing Surface
- [ ] `frontend/src/components/LuminousHero/index.js` *(new)* — Theme-aware cursor-reactive luminous halo hero using `requestAnimationFrame` pointer interpolation (`--halo-x`, `--halo-y`) with eucalyptus-sage and mist-periwinkle atmospheric gradients (subtle luminous bloom in Midnight Slate; airy mist refraction in Morning Mist), reduced-motion fallback, and smooth scroll cues.
- [ ] `frontend/src/pages/index.js` — Rebuild landing page with `Navbar`, `LuminousHero`, live health/telemetry strip (gracefully handling offline backend without redirecting), interactive 4-stage pipeline showcase, and semantic dual-theme surfaces.

### Phase E — SSE Console, Dual-Theme Diff & Sandbox Viewer, Page Upgrades
- [ ] `frontend/src/services/api.js` — Standardize all REST endpoints (`auth`, `incidents`, `metrics`, `presets`, `verify`, `health`), ensure default `NEXT_PUBLIC_API_URL`, and restrict 401 auto-redirect to protected calls.
- [ ] `frontend/src/services/stream.js` *(new)* — `fetch()` + `ReadableStream` SSE client for `POST /api/incidents/analyze/stream` with Bearer auth header, event parser (`stage:start`, `stage:complete`, `patch:delta`, `pipeline:complete`, `pipeline:error`), and `AbortController` cancel support.
- [ ] `frontend/src/components/AgentTimeline/index.js` — Upgrade to interactive 4-stage pipeline console with live per-stage elapsed timers, expandable structured outputs (parsed metadata, RCA confidence gauge & fix hint, LLM vs. Fallback badge), streaming status, and dynamic model labels.
- [ ] `frontend/src/components/CodeDiffViewer/index.js` — Implement real LCS line diffing, Split / Unified view switcher, dual-theme PrismJS syntax highlighting, copy-patch button, proper horizontal scrolling (remove `truncate`), and semantic `--diff-add`/`--diff-del` styling (fixing `bg-green-955/25`).
- [ ] `frontend/src/components/SandboxTerminal/index.js` *(new)* — Dual-theme interactive verification runner allowing command selection from `verificationCommands`, live execution feedback, stdout/stderr/exit-code/duration display, and persisted run history.
- [ ] `frontend/src/pages/console.js` — Wire to `AppShell`, `streamIncidentAnalysis()` (SSE with live Abort/Cancel button), interactive `AgentTimeline`, live streaming token panel transitioning into `CodeDiffViewer` + `SandboxTerminal`, and clean single-mount preset loading.
- [ ] `frontend/src/pages/incidents/[id].js` — Wire to `AppShell`, replace raw `<pre>` with `CodeDiffViewer`, integrate persisted `SandboxTerminal`, add user-facing error/success banners, and use `api.js`.
- [ ] `frontend/src/pages/dashboard.js` & `frontend/src/pages/incidents/index.js` — Migrate to `AppShell`, `api.js`, `useAuthStore` (removing unguarded `JSON.parse`), fix `useEffect` filter/pagination dependencies, and make table rows keyboard-accessible.
- [ ] `frontend/src/pages/login.js` & `frontend/src/pages/register.js` — Migrate to dual-theme centered auth layout with `ResilifyLogo`, `ThemeToggle`, `api.js`, and inline password/validation feedback.
- [ ] `frontend/src/services/socket.js` — Deprecate/remove once SSE streaming is verified end-to-end (or retain strictly for optional multi-tab live incident feed).

---

*Awaiting your confirmation on this plan before modifying any existing source files.*
