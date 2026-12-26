<p align="center">
  <img src="./frontend/public/resilify-logo.png" alt="Resilify AI" width="168" />
</p>

<h1 align="center">Resilify AI</h1>

<p align="center">
  <strong>Self-Healing Local SRE &amp; Incident Recovery Platform</strong><br />
  4-Stage Local Ollama Pipeline · Real-Time SSE Streaming · Isolated Sandbox Verification · Dual-Theme WebGL2 UI
</p>

<p align="center">
  <img alt="Next.js 14" src="https://img.shields.io/badge/Next.js-14.2.4-07090F?style=flat-square" />
  <img alt="Express 4" src="https://img.shields.io/badge/Express-4.19.2-07090F?style=flat-square" />
  <img alt="Ollama Local LLM" src="https://img.shields.io/badge/Ollama-Local_LLM-5EC4B6?style=flat-square" />
  <img alt="MongoDB" src="https://img.shields.io/badge/MongoDB-Mongoose_8-7B96E8?style=flat-square" />
  <img alt="License MIT" src="https://img.shields.io/badge/License-MIT-475569?style=flat-square" />
</p>

<p align="center">
  <a href="https://resilify-ai.vercel.app"><strong>Live Web App</strong></a> ·
  <a href="https://github.com/Divyam-2005/resilify-AI/releases/latest"><strong>Windows Desktop App (v2.1.0)</strong></a> ·
  <a href="#architecture"><strong>Architecture</strong></a>
</p>

<img width="750" height="480" alt="image" src="https://github.com/user-attachments/assets/904d8499-1226-48bf-97f9-8ab5883a9022" />


---

## Why Resilify AI?

When a production microservice fails, engineers lose critical minutes parsing noisy stack traces, tracing root causes across frames, writing defensive patches, and validating fixes before deployment.

**Resilify AI v2** automates the entire recovery loop locally on developer hardware with **zero cloud LLM API costs** and **zero source-code exfiltration**. Paste a stack trace (or ingest crashes via webhook) and watch a 4-stage multi-agent pipeline stream structured diagnostics, render an LCS syntax-highlighted diff, and execute isolated V8 syntax and assertion tests in real time.

---

## Key v2 Capabilities

- **4-Stage Local Ollama Agent Pipeline**: Sequential **Log Parser → Root Cause Analysis → Patch Synthesis → Isolated Sandbox Verification**, backed by Zod schema validation, single-pass JSON-repair retries, `LLM_FALLBACK_MODEL` failover, and `CRITICAL`-preserving deterministic fallback rules.
- **Native SSE Streaming & Instant VRAM Hygiene**: `POST /api/incidents/analyze/stream` streams delta-only tokens (`llm:token`), live stage latencies (`stage:start` / `stage:complete`), and sandbox stdout (`sandbox:stdout` / `sandbox:result`). Every Ollama call and child process is bound to an `AbortController` — closing the tab or clicking **Stop Run** (`POST /api/incidents/:id/cancel`) immediately aborts local inference.
- **Hardened Allowlisted Sandbox Verification**: Eliminates `child_process.exec` RCE by running `spawn(..., { shell: false })` inside ephemeral `os.tmpdir()` directories with strict command allowlists (`sandbox:verify`, `node --check`, `node --test`, `node -v`), 10s execution timeouts, 32 KB output caps, and real V8 syntax + `node:test` assertions.
- **Dual-Contrast Atmospheric UI (Dark `#07090F` & Light `#EEF2F6`)**: DeepMind / Linear-inspired minimalist shell with a zero-flash theme bootstrap, WebGL2 GLSL cursor-reactive `LuminousHalo` (with Canvas2D fallback and seamless real-time theme crossfade), global `⌘K` Command Palette, error boundaries, and non-intrusive dual-theme toasts.
- **Interactive Diff Studio & Telemetry Dashboard**: True LCS line-level `Split / Unified` code diffs with dual-theme PrismJS syntax highlighting and one-click **Copy Unified Diff**, paired with an observability dashboard tracking MTTD, sandbox verification pass rate, severity breakdown, 7-day resolution trend, and per-stage latencies.

---

## Architecture

```mermaid
flowchart LR
    A[Log Ingestion / Webhook / Presets] --> B[01 Log Parser Agent<br/>Zod Schema + CRITICAL Fallback]
    B --> C[02 Root Cause Agent<br/>Frame Isolation + Confidence]
    C --> D[03 Patch Synthesis Agent<br/>Ollama SSE Delta Stream]
    D --> E[04 Isolated Sandbox<br/>shell:false · node --check & --test]
    E --> F[(MongoDB Persistence<br/>Incidents + Latencies + Result)]
    F --> G[Telemetry & Observability<br/>MTTD · Pass Rate · Trends]

    D -. "SSE: stage:* · llm:token" .-> UI[Next.js 14 Operator Console<br/>Diff Studio · Sandbox Terminal]
    E -. "SSE: sandbox:stdout · result" .-> UI
    UI -. "AbortController / POST :id/cancel" .-> D
```

---

## Tech Stack

| Layer | Stack |
|---|---|
| **Frontend** | Next.js `14.2.4` (Pages Router, JS), React `18.3`, Tailwind CSS `3.4.4`, Zustand `4.5`, PrismJS, Lucide Icons, WebGL2 GLSL |
| **Backend** | Node.js `>=18` (CommonJS), Express `4.19.2`, Mongoose `8.4`, Zod `3.25`, OpenAI SDK (local Ollama `/v1`), native SSE |
| **Database** | MongoDB Atlas / Local MongoDB |
| **Local Inference** | Ollama (`qwen2.5-coder:1.5b-instruct-q4_K_M` primary, `llama3.2:1b-instruct-q4_K_M` fallback) |
| **Testing** | Node.js built-in test runner (`node --test`), Next.js ESLint + production build gate |

---

## Local Setup

### Prerequisites
- **Node.js** `>= 18.0.0` (tested on Node 24)
- **MongoDB** (Atlas free cluster or local `mongod`)
- **Ollama** ([ollama.com](https://ollama.com)) — *optional if using Demo Mode*

### 1. Clone the Repository
```bash
git clone https://github.com/Divyam-2005/resilify-AI.git
cd resilify-AI
```

### 2. Pull Local Ollama Models (Optional for Demo Mode)
```bash
ollama pull qwen2.5-coder:1.5b-instruct-q4_K_M
ollama pull llama3.2:1b-instruct-q4_K_M
```

### 3. Configure & Start Backend (`http://localhost:5000`)
```bash
cd backend
cp .env.example .env
# Edit backend/.env with your MONGODB_URI, JWT_SECRET, and WEBHOOK_SECRET
npm install
npm run dev
```

Run backend verification tests at any time:
```bash
npm test
```

### 4. Configure & Start Frontend (`http://localhost:3000`)
```bash
cd ../frontend
cp .env.example .env.local
npm install
npm run dev
```

---

## Environment Variables

### Backend (`backend/.env` — see `backend/.env.example`)

| Variable | Default | Description |
|---|---|---|
| `PORT` | `5000` | Express HTTP port |
| `NODE_ENV` | `development` | Runtime environment (`development` / `production`) |
| `MONGODB_URI` | *(required in prod)* | MongoDB connection string |
| `JWT_SECRET` | *(required in prod)* | Secret used to sign/verify Bearer JWTs |
| `JWT_EXPIRES_IN` | `7d` | JWT expiration window |
| `FRONTEND_URL` | `http://localhost:3000` | Primary CORS origin |
| `ALLOWED_ORIGINS` | `http://localhost:3000,http://127.0.0.1:3000` | Comma-separated CORS allowlist |
| `WEBHOOK_SECRET` | *(recommended)* | Shared secret validated via `timingSafeEqual` on `POST /api/webhooks` |
| `LLM_BASE_URL` | `http://localhost:11434/v1` | Local Ollama OpenAI-compatible base URL |
| `LLM_API_KEY` | `ollama` | API key passed to OpenAI SDK |
| `LLM_MODEL` | `qwen2.5-coder:1.5b-instruct-q4_K_M` | Primary Ollama model |
| `LLM_FALLBACK_MODEL` | `llama3.2:1b-instruct-q4_K_M` | Automatic secondary Ollama fallback model |
| `LLM_TIMEOUT_MS` | `90000` | Inference timeout (ms) tuned for CPU laptops |
| `SANDBOX_TIMEOUT_MS` | `10000` | Hard child-process timeout for sandbox verification |
| `SANDBOX_MAX_OUTPUT_BYTES` | `32768` | Maximum stdout+stderr cap (32 KB) per sandbox run |

### Frontend (`frontend/.env.local` — see `frontend/.env.example`)

| Variable | Default | Description |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | `http://localhost:5000/api` | Resilify AI Backend REST + SSE base URL |

---

## Test Immediately in Demo Mode (No GPU Required)

Want to experience the full 4-stage SSE stream, LCS code diff viewer, and **real** isolated sandbox verification without pulling an Ollama model?

1. Start both servers (`backend` on `:5000`, `frontend` on `:3000`) and create a local account at `/register`.
2. Open **`/console`** (or press **`⌘K` / `Ctrl+K`** anywhere to open the Command Palette).
3. If Ollama is offline, Resilify AI automatically highlights and activates **Demo Mode** (`demoMode: true`).
4. Pick one of the 3 curated crash presets (**Null Pointer Dereference**, **MongoDB Connection Pool Exhaustion**, or **Async Race Condition**) and click **Run Diagnostic Pipeline**.
5. Watch all 4 SSE stages stream live token deltas, inspect structured stage JSON outputs, copy the unified diff, and watch real `node --check` + `node --test` assertions execute in the Sandbox Terminal — or test mid-flight cancellation with **Stop Run**.

---

## API Overview

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| `GET` | `/api/system/health` | Public | Live MongoDB ping + Ollama `/api/tags` model discovery |
| `GET` | `/api/incidents/presets` | Public | 3 curated production crash traces |
| `POST` | `/api/auth/register` / `login` | Public | Account creation & JWT authentication |
| `POST` | `/api/incidents/analyze/stream` | Bearer | Real-time SSE 4-stage pipeline + sandbox stream (`X-Incident-Id`) |
| `POST` | `/api/incidents/:id/cancel` | Bearer | Abort an in-flight pipeline run immediately |
| `POST` | `/api/incidents/:id/verify` | Bearer | Run allowlisted isolated sandbox verification on a saved patch |
| `GET` | `/api/incidents` & `/:id` | Bearer | Paginated/filterable incident archive & full detail report |
| `GET` | `/api/metrics` & `/summary` | Public / Bearer | Aggregated MTTD, sandbox pass rate, trends, and stage latencies |
| `POST` | `/api/webhooks` | `x-webhook-secret` | External crash/alert ingestion endpoint |

---

## License

MIT
