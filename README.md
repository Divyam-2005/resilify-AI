# Resilify AI

> **Self-Healing SRE & Incident Management Platform**
> AI-driven incident diagnosis powered by a Local LLM — zero cloud API costs.

---

## Problem Statement

Modern engineering teams are overwhelmed by microservice failures. When a production incident occurs, developers must manually sift through thousands of log lines, cross-reference stack traces, identify root causes, and craft code fixes — often under significant time pressure. This process is slow, error-prone, and expensive.

**Resilify AI** solves this by automating the entire diagnostic pipeline: from raw stack trace ingestion, through AI-powered root cause analysis, to a proposed code patch with a side-by-side diff — all running on a standard developer laptop using a quantized local LLM via Ollama or LM Studio.

---

## Features

- **4-Stage AI Agent Pipeline**: Log Parser > Root Cause Agent > Patch Synthesis Agent > Monitoring Agent
- **Local LLM Integration**: Targets `qwen2.5-coder:1.5b-instruct-q4_K_M` via Ollama (zero API costs, < 2.5 GB RAM)
- **Real-Time Streaming**: Socket.IO streams live agent progress step-by-step to the frontend
- **Fallback Rule Engine**: If LLM is offline, a deterministic rule-based parser handles common errors
- **Side-by-Side Patch Viewer**: Git-style diff of original code vs. AI-proposed fix
- **Operator Dashboard**: Metrics grid with severity distribution, resolution rates, and recent activity
- **Interactive Log Console**: Paste stack traces manually or load from built-in sample presets
- **Incident CRUD**: Full create, read, update (status lifecycle), and delete with search and filters
- **JWT Authentication**: bcryptjs (cost 12), protected routes, Zustand state persistence
- **Security-First**: Helmet headers, restricted CORS, input validation via express-validator, zero credential exposure

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 14 (Pages Router), React 18, Tailwind CSS 3 |
| State Management | Zustand |
| HTTP Client | Axios |
| Real-Time | Socket.IO Client |
| Code Viewer | PrismJS / Monaco Editor |
| Backend | Node.js, Express.js |
| Database | MongoDB Atlas (Mongoose ODM) |
| Authentication | JWT, bcryptjs |
| Security | Helmet, CORS, express-validator |
| AI Orchestration | OpenAI Node SDK (targeting local Ollama / LM Studio) |
| Local LLM | qwen2.5-coder:1.5b-instruct-q4_K_M (primary), llama3.2:1b (fallback) |

---

## Screenshots

> *(Screenshots will be added after UI implementation in Phase 3)*

| Dashboard | AI Console | Incident Report |
|---|---|---|
| Coming in Phase 3 | Coming in Phase 3 | Coming in Phase 3 |

---

## Live Demo

| Service | URL |
|---|---|
| Frontend (Vercel) | *Coming in Phase 5* |
| Backend API (Render) | *Coming in Phase 5* |
| API Health Check | `GET /api/health` |

---

## Architecture

```
[Raw Stack Trace]
       │
       ▼
Log Parser Agent ────► Extracts Error Type & Severity
       │
       ▼
Root Cause Agent ────► Identifies File, Function & Logic Failure
       │
       ▼
Patch Agent      ────► Synthesizes Code Fix & Diff (Local LLM)
       │
       ▼
Monitoring Agent ────► Emits Socket.IO Event & Saves to MongoDB
```

---

## Local Setup Instructions

### Prerequisites

- Node.js >= 18.0.0
- npm >= 9.x
- Git
- MongoDB Atlas account (free tier)
- Ollama installed and running ([ollama.ai](https://ollama.ai))

### 1. Clone the Repository

```bash
git clone https://github.com/YOUR_USERNAME/resilify-ai.git
cd resilify-ai
```

### 2. Install Ollama Model

```bash
# Primary model (recommended for 4-core CPU laptops)
ollama pull qwen2.5-coder:1.5b-instruct-q4_K_M

# Fallback model
ollama pull llama3.2:1b-instruct-q4_K_M
```

### 3. Configure Backend

```bash
cd backend
cp .env.example .env
# Edit .env with your real MongoDB Atlas URI and JWT secret
npm install
npm run dev
```

Backend will start at: `http://localhost:5000`

### 4. Configure Frontend

```bash
cd frontend
cp .env.example .env.local
# .env.local already points to localhost:5000 by default
npm install
npm run dev
```

Frontend will start at: `http://localhost:3000`

---

## Environment Variables

### Backend (`backend/.env`)

| Variable | Description | Example |
|---|---|---|
| `PORT` | Express server port | `5000` |
| `NODE_ENV` | Runtime environment | `development` |
| `MONGODB_URI` | MongoDB Atlas connection string | `mongodb+srv://...` |
| `JWT_SECRET` | 64-byte random secret for JWT signing | `your_secret_here` |
| `JWT_EXPIRES_IN` | JWT expiry duration | `7d` |
| `FRONTEND_URL` | Allowed CORS origin | `http://localhost:3000` |
| `LLM_BASE_URL` | Local LLM endpoint | `http://localhost:11434/v1` |
| `LLM_API_KEY` | LLM API key (use `ollama` for Ollama) | `ollama` |
| `LLM_MODEL` | Primary model identifier | `qwen2.5-coder:1.5b-instruct-q4_K_M` |
| `LLM_FALLBACK_MODEL` | Fallback model identifier | `llama3.2:1b-instruct-q4_K_M` |
| `LLM_TIMEOUT_MS` | LLM request timeout in ms | `90000` |

### Frontend (`frontend/.env.local`)

| Variable | Description | Example |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | Backend REST API base URL | `http://localhost:5000/api` |
| `NEXT_PUBLIC_SOCKET_URL` | Backend Socket.IO URL | `http://localhost:5000` |

> **Security Notice**: Never commit `.env` or `.env.local` files. Only `.env.example` files are tracked in git.

---

## API Endpoints

### Health & Authentication

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/api/health` | None | System health check |
| POST | `/api/auth/register` | None | Create new developer account |
| POST | `/api/auth/login` | None | Authenticate and receive JWT |
| GET | `/api/auth/me` | Bearer | Get current user profile |

### Incidents

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/api/incidents` | Bearer | List incidents (search, filter, paginate) |
| POST | `/api/incidents/analyze` | Bearer | Run AI agent pipeline on log input |
| GET | `/api/incidents/:id` | Bearer | Get full incident report |
| PATCH | `/api/incidents/:id/status` | Bearer | Update lifecycle status |
| DELETE | `/api/incidents/:id` | Bearer | Delete incident record |

### Metrics & Presets

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/api/metrics/summary` | Bearer | Aggregated dashboard statistics |
| GET | `/api/metrics/presets` | Bearer | Sample stack traces for demos |

---

## Development Phases

| Phase | Status | Description |
|---|---|---|
| Phase 1 | ✅ Complete | Project setup, folder scaffold, auth system, DB models |
| Phase 2 | 🔜 Next | Local AI service, agent pipeline, LLM integration |
| Phase 3 | ⏳ Pending | Socket.IO streaming, terminal UI, code diff viewer |
| Phase 4 | ⏳ Pending | Incident CRUD UI, metrics, dashboard widgets |
| Phase 5 | ⏳ Pending | Vercel + Render deployment, production docs |

---

## Security

- **Zero Credential Exposure**: All secrets are in `.env` files excluded by `.gitignore`
- **Password Hashing**: bcryptjs with cost factor 12
- **JWT Protection**: All incident and metrics endpoints require valid Bearer token
- **Input Validation**: express-validator on all POST/PATCH endpoints
- **HTTP Security Headers**: Helmet middleware applied globally
- **CORS**: Restricted to configured `FRONTEND_URL` only

---

## Folder Structure

```
resilify-ai/
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   │   ├── AppShell/
│   │   │   ├── StatCard/
│   │   │   ├── LogConsole/
│   │   │   ├── CodeDiffViewer/
│   │   │   └── AgentTimeline/
│   │   ├── pages/
│   │   │   ├── index.js          (Landing page)
│   │   │   ├── login.js
│   │   │   ├── register.js
│   │   │   ├── dashboard.js
│   │   │   ├── console.js        (AI Console)
│   │   │   └── incidents/
│   │   │       ├── index.js
│   │   │       └── [id].js
│   │   ├── services/
│   │   │   ├── api.js
│   │   │   └── socket.js
│   │   └── styles/
│   │       └── globals.css
│   ├── package.json
│   └── .env.example
├── backend/
│   ├── src/
│   │   ├── agents/
│   │   │   ├── parserAgent.js
│   │   │   ├── rcaAgent.js
│   │   │   └── patchAgent.js
│   │   ├── config/
│   │   │   ├── db.js
│   │   │   ├── env.js
│   │   │   └── socket.js
│   │   ├── controllers/
│   │   │   ├── authController.js
│   │   │   └── incidentController.js
│   │   ├── middleware/
│   │   │   ├── auth.js
│   │   │   └── errorHandler.js
│   │   ├── models/
│   │   │   ├── User.js
│   │   │   └── Incident.js
│   │   ├── routes/
│   │   │   ├── authRoutes.js
│   │   │   ├── incidentRoutes.js
│   │   │   └── metricRoutes.js
│   │   ├── services/
│   │   │   └── localAiService.js
│   │   ├── app.js
│   │   └── server.js
│   ├── package.json
│   └── .env.example
├── .gitignore
└── README.md
```

---

## License

MIT — Built as a college project demonstrating full-stack AI engineering with local LLM orchestration.