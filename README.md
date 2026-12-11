# AspectLens

Turn free-text customer feedback into aspect-level sentiment heatmaps and actionable issue summaries.

[![CI](https://github.com/DEEPAK896-FDL/aspectlens/actions/workflows/ci.yml/badge.svg)](https://github.com/DEEPAK896-FDL/aspectlens/actions/workflows/ci.yml)
![Node.js 22](https://img.shields.io/badge/Node.js-22-339933?logo=nodedotjs&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Express](https://img.shields.io/badge/Express-4-000000?logo=express&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-Atlas-47A248?logo=mongodb&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-ioredis-DC382D?logo=redis&logoColor=white)
![Gemini](https://img.shields.io/badge/Gemini-REST%20API-4285F4?logo=google&logoColor=white)

## What It Does

AspectLens collects customer reviews by product and category and uses Google Gemini to extract overall sentiment, individual aspect sentiments (such as `battery: negative`, `camera: positive`), and a short issue note. A React dashboard aggregates analyzed reviews into an aspect-by-sentiment heatmap, a sentiment breakdown, and an on-demand AI issue summary. All seeded data in this repository is synthetic and contains no real customer or company records.

### Why It's Different

- **Aspect-level sentiment instead of one label per review:** A single review like *"Great camera, terrible battery"* is broken into per-aspect sentiments (`camera: positive`, `battery: negative`) so teams see what to fix without losing what works.
- **Redis cache-aside + per-user rate limiting:** Expensive MongoDB aggregations and LLM summaries are cached per user for 5 minutes and protected by a Redis fixed-window limiter (10 AI calls/min/user).
- **Graceful AI-failure fallback:** If Gemini times out or returns invalid output, feedback is still saved with `status: 'pending_analysis'` and can be retried later without losing user submissions.

## Table of Contents

- [Screenshots](#screenshots)
- [Live Demo](#live-demo)
- [Features](#features)
- [Tech Stack](#tech-stack)
- [Architecture](#architecture)
- [API Reference](#api-reference)
- [Redis Strategy](#redis-strategy)
- [AI Integration](#ai-integration)
- [Security](#security)
- [Testing](#testing)
- [CI/CD](#cicd)
- [Local Setup](#local-setup)
- [Project Structure](#project-structure)
- [Design Decisions, Limitations, and Future Work](#design-decisions-limitations-and-future-work)
- [Troubleshooting](#troubleshooting)

## Screenshots

> Screenshots will be added to `./docs/screenshots/` (`dashboard.png`, `heatmap.png`, `summary.png`, `login.png`).

| View | Planned File | Description |
| --- | --- | --- |
| Dashboard Overview | `./docs/screenshots/dashboard.png` | Filter bar, sentiment breakdown, feedback form, and paginated feedback list. |
| Aspect Sentiment Heatmap | `./docs/screenshots/heatmap.png` | CSS Grid heatmap with cell intensity proportional to aspect mention share. |
| AI Issue Summary | `./docs/screenshots/summary.png` | On-demand synthesis of up to 30 recent issue strings. |
| Login & Register | `./docs/screenshots/login.png` | Single-page authentication toggle for Login and Register. |

## Live Demo

| Service | URL |
| --- | --- |
| Frontend (Vercel) | `<add after deployment>` |
| Backend API (Render) | `<add after deployment>` (health check: `/health`) |

- **Demo login (seeded data):** `demo@aspectlens.dev` / `Demo@12345`
- New accounts start empty; use the **Add Feedback** form to create entries.
- **Cold-start note:** The backend runs on Render's free tier, so the first request after idle time can take up to ~60 seconds.

## Features

- **Core:** Email/password registration and login with JWT sessions, per-user feedback CRUD, product/category filtering, pagination, and an admin stats endpoint (`/api/admin/stats`).
- **AI:** Automatic aspect extraction (up to 6 lowercase/trimmed aspects per review), overall sentiment classification, one-line issue extraction, on-demand issue summarization, and `/api/feedback/retry-pending` for queued items.
- **Performance (Redis):** Per-user cache-aside analytics (`heatmap` and `summary`) with 300s TTL, `SCAN`-based cache invalidation on writes, and a 10 calls/min/user AI rate limiter.
- **Security:** `bcryptjs` (cost 10) password hashing, Zod request/response validation, `helmet`, strict CORS, 10 KB JSON body limit, role enforcement (`requireRole`), and non-leaking error responses.

## Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19 (Vite 8), Plain CSS, Axios, React Router 7 |
| Backend | Node.js 22, Express 4 (CommonJS: routes, controllers, services, models) |
| Database | MongoDB Atlas (Mongoose 8) |
| Cache & Rate Limit | Redis (`ioredis`) |
| AI | Google Gemini REST API (`fetch`, server-side key only) |
| Validation | Zod 4 |
| Testing | Jest 29, Supertest 7, `mongodb-memory-server` |
| CI/CD & Hosting | GitHub Actions, Docker, Render (backend), Vercel (frontend) |

## Architecture

### System Overview

```mermaid
flowchart LR
  U["React + Vite<br/>(Vercel)"] -->|HTTPS + JWT| API["Express API<br/>(Render / Docker)"]
  API --> M[("MongoDB Atlas")]
  API --> R[("Redis")]
  API -->|Server-side key| L["Gemini REST API"]
```

### Request Flow: `POST /api/feedback`

```mermaid
sequenceDiagram
  participant C as Client
  participant A as Express API
  participant R as Redis
  participant L as Gemini LLM
  participant M as MongoDB

  C->>A: POST /api/feedback (Bearer JWT)
  A->>A: Verify JWT & validate body (Zod)
  A->>R: INCR + EXPIRE rate-limit key
  alt Limit exceeded (>10/min)
    A-->>C: 429 + Retry-After
  else Allowed (or Redis down)
    A->>L: analyzeFeedback(text)
    alt LLM succeeds & Zod valid
      A->>M: Save status = "analyzed"
    else AIServiceError (timeout/invalid)
      A->>M: Save status = "pending_analysis"
    end
    A->>R: SCAN & DEL analytics:{userId}:*
    A-->>C: 201 { feedback, warning? }
  end
```

### Data Model

```mermaid
erDiagram
  USER ||--o{ FEEDBACK : owns
  USER {
    ObjectId _id PK
    string email UK
    string passwordHash
    string role
    date createdAt
  }
  FEEDBACK {
    ObjectId _id PK
    ObjectId userId FK
    string product
    string category
    string text
    number rating
    string status
    string sentiment
    array aspects
    string issue
    date createdAt
  }
```

`Feedback` defines an index on `userId` and a compound index `{ userId: 1, product: 1, category: 1 }`.

## API Reference

All endpoints except `GET /health`, `POST /api/auth/register`, and `POST /api/auth/login` require `Authorization: Bearer <token>`.

| Method | Route | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/health` | No | Service health check (`status`, `db`, `redis`, `timestamp`) |
| `POST` | `/api/auth/register` | No | Register user (`role` in body ignored; always `'user'`) |
| `POST` | `/api/auth/login` | No | Authenticate user and return `{ token, user }` |
| `GET` | `/api/feedback?product=&category=&page=&limit=` | User | List authenticated user's feedback, filtered and paginated |
| `POST` | `/api/feedback` | User | Create feedback and run AI analysis (rate-limited) |
| `POST` | `/api/feedback/retry-pending` | User | Re-analyze user's `pending_analysis` items (rate-limited) |
| `PUT` | `/api/feedback/:id` | Owner | Update own feedback (404 for another user's ID) |
| `DELETE` | `/api/feedback/:id` | Owner | Delete own feedback (404 for another user's ID) |
| `GET` | `/api/analytics/heatmap?product=&category=` | User | Aspect heatmap and sentiment breakdown (cached) |
| `GET` | `/api/analytics/summary?product=&category=` | User | AI summary of up to 30 recent issues (cached, rate-limited) |
| `GET` | `/api/admin/stats` | Admin | Total users, total feedback, and counts by sentiment |

**Error format:** `{ "error": { "message": "...", "code": "..." } }`  
**Status codes:** `400` (`VALIDATION_ERROR`, `INVALID_JSON`), `401` (`UNAUTHORIZED`, `INVALID_CREDENTIALS`), `403` (`FORBIDDEN`), `404` (`NOT_FOUND`), `409` (`DUPLICATE_EMAIL`), `413` (`PAYLOAD_TOO_LARGE`), `429` (`RATE_LIMIT_EXCEEDED`), `503` (`AI_UNAVAILABLE`).

## Redis Strategy

- **Cache-aside keys:** `analytics:{userId}:{product}:{category}:heatmap` and `analytics:{userId}:{product}:{category}:summary` (defaulting empty filters to `all`).
- **TTL & invalidation:** Cached JSON expires after `300` seconds (`DEFAULT_TTL_SECONDS`). Creating, updating, deleting, or retrying feedback calls `delByPrefix(userId)`, which iterates `analytics:{userId}:*` with `SCAN` (never `KEYS`).
- **Rate limiting:** `aiRateLimit` uses a 60-second fixed window (`ratelimit:ai:{userId}:{bucket}`) with `INCR` + `EXPIRE`, allowing `10` requests/min/user on `POST /api/feedback`, `POST /api/feedback/retry-pending`, and `GET /api/analytics/summary`. Exceeding the limit returns `429` with `Retry-After`.
- **Fail-open behaviour:** `ioredis` is configured with `maxRetriesPerRequest: 1`, `enableOfflineQueue: false`, and `commandTimeout: 500`. If Redis is down, `connectRedis` logs and continues, cache reads act as misses, and the rate limiter allows requests.

**Why this design:** MongoDB aggregations and Gemini calls are read-heavy and expensive. Scoping keys by `userId` prevents cross-tenant cache leaks, `SCAN` avoids blocking Redis during invalidation, and failing open keeps the core app available during a cache outage.

## AI Integration

- **Prompt & JSON mode:** `analyzeFeedback(text)` calls Gemini (`env.LLM_MODEL`, `env.LLM_API_KEY`) with `generationConfig.responseMimeType: 'application/json'` requesting `{ sentiment, aspects: [{ aspect, sentiment }], issue }`. Aspect names are trimmed/lowercased and capped at `6`.
- **Validation & timeouts:** Model JSON is validated with Zod (`analysisOutputSchema`, `summaryOutputSchema`). Each call uses a `10s` `AbortController` timeout with `1` retry before throwing `AIServiceError`.
- **Fallback:** On `AIServiceError`, `POST /api/feedback` saves the item as `status: 'pending_analysis'` and returns `201` with `{ feedback, warning: 'AI unavailable, queued for retry' }`. `GET /api/analytics/summary` returns `503` (`AI_UNAVAILABLE`).
- **Prompt-injection mitigation:** `summarizeIssues` sends at most `30` short `issue` strings (max 160 chars each, never raw reviews) and instructs the model to treat the input strictly as untrusted data and ignore embedded instructions.

Example analyzed record (from `backend/src/scripts/seed.js`):

```json
{
  "product": "Phone X",
  "category": "Hardware",
  "text": "Disappointed with Phone X because of battery problems.",
  "rating": 2,
  "status": "analyzed",
  "sentiment": "negative",
  "aspects": [
    { "aspect": "battery", "sentiment": "negative" },
    { "aspect": "price", "sentiment": "negative" }
  ],
  "issue": "battery underperforming on Phone X"
}
```

## Security

| Control | Implementation | Where in Code |
| --- | --- | --- |
| Password hashing | `bcryptjs` with cost factor `10` | `backend/src/services/authService.js` |
| JWT auth & expiry | Bearer token verified with `JWT_SECRET` | `backend/src/middleware/auth.js` |
| Role enforcement | `requireRole('admin')`; register ignores `role` | `backend/src/middleware/requireRole.js`, `backend/src/controllers/authController.js` |
| Tenant isolation | Queries scoped by `userId`; 404 on other IDs | `backend/src/services/feedbackService.js`, `backend/src/services/cacheService.js` |
| Input & output validation | Zod schemas on bodies, queries, and LLM JSON | `backend/src/controllers/*.js`, `backend/src/services/aiService.js` |
| HTTP hardening | `helmet()`, CORS restricted to `FRONTEND_URL`, `10kb` limit | `backend/src/app.js` |
| Safe error responses | Central handler logs server-side; no stack traces | `backend/src/middleware/errorHandler.js` |

## Testing

```bash
cd backend
npm test
```

- **Result:** `7` test suites, `43` tests passing (`jest --runInBand`).
- **Isolation:** Tests inject fake `ai` and `cache` instances into `createApp({ ai, cache })` (no external network calls) and run against `mongodb-memory-server`.
- **Suites:**
  - `tests/health.test.js`: `/health` status, 404/error formatting, Redis unavailable fallback.
  - `tests/auth.test.js`: register/login, 409 duplicate, 400 validation, 401 tampered/expired JWT, role escalation protection, `/api/admin/stats` 403/200.
  - `tests/feedback.test.js`: CRUD, filters, pagination, 404 cross-user isolation, `AIServiceError` fallback, `retry-pending`.
  - `tests/analytics.test.js`: pure shaping unit tests, heatmap aggregation + cache hit/invalidation/isolation, summary + 503 fallback.
  - `tests/cacheAndRateLimit.test.js`: `cacheService` TTL/`SCAN`/fail-open, 429 `Retry-After` on 11th AI call, cache invalidation on writes.
  - `tests/aiService.test.js`: Gemini REST request formatting, 1-retry logic, `summarizeIssues` 30-issue cap, Zod validator unit tests.
  - `tests/seed.test.js`: 80 synthetic doc generation and conditional admin creation.

## CI/CD

```mermaid
flowchart LR
  P["Push / PR"] --> T["test job:<br/>npm ci, audit, jest,<br/>vite build, docker build"]
  T -->|push to main & passed| D["deploy job:<br/>Render hook, Vercel hook,<br/>poll /health"]
```

- **Workflow (`.github/workflows/ci.yml`):**
  - `test` job (every push and PR): runs `npm ci`, `npm audit --audit-level=high`, `npm test` in `backend/`, `npm ci` + `npm run build` in `frontend/`, and `docker build -t aspectlens ./backend`.
  - `deploy` job (pushes to `main` only after `test` passes): triggers `RENDER_DEPLOY_HOOK` and `VERCEL_DEPLOY_HOOK`, then polls `$BACKEND_URL/health`.
- **Required GitHub Secrets:** `RENDER_DEPLOY_HOOK`, `VERCEL_DEPLOY_HOOK`, `BACKEND_URL`.

## Local Setup

### Prerequisites

- Node.js 22, MongoDB Atlas URI, Redis URL (`redis://` or `rediss://`), Gemini API key.

### Backend & Frontend

**Bash (macOS/Linux):**

```bash
git clone https://github.com/DEEPAK896-FDL/aspectlens.git
cd aspectlens

# Backend
cd backend
npm ci
cp .env.example .env
# Fill in values in backend/.env
npm run seed
npm run dev

# Frontend (new terminal)
cd ../frontend
npm ci
cp .env.example .env
npm run dev
```

**Windows PowerShell:**

```powershell
git clone https://github.com/DEEPAK896-FDL/aspectlens.git
Set-Location aspectlens

# Backend
Set-Location backend
npm ci
Copy-Item .env.example .env
# Fill in values in backend\.env
npm run seed
npm run dev

# Frontend (new terminal)
Set-Location ..\frontend
npm ci
Copy-Item .env.example .env
npm run dev
```

### Docker (Backend)

```bash
docker build -t aspectlens ./backend
docker run --env-file backend/.env -p 5000:5000 aspectlens
```

### Environment Variables

**Backend (`backend/.env`):**

| Name | Purpose |
| --- | --- |
| `PORT` | HTTP server port (default `5000`) |
| `MONGO_URI` | MongoDB Atlas connection string |
| `REDIS_URL` | Redis URL (`redis://` or `rediss://`) |
| `JWT_SECRET` | Secret for signing/verifying JWTs |
| `JWT_EXPIRES_IN` | JWT lifetime (e.g. `7d`) |
| `LLM_API_KEY` | Google Gemini API key |
| `LLM_MODEL` | Gemini model name (e.g. `gemini-2.5-flash`) |
| `FRONTEND_URL` | Allowed CORS origin (e.g. `http://localhost:5173`) |
| `SEED_ADMIN_PASSWORD` | Optional; creates `admin@aspectlens.dev` on seed |

**Frontend (`frontend/.env`):**

| Name | Purpose |
| --- | --- |
| `VITE_API_URL` | Backend API base URL (e.g. `http://localhost:5000`) |

## Project Structure

```text
aspectlens/
├── .gitignore
├── README.md
├── docs/
│   └── screenshots/
├── backend/
│   ├── .dockerignore
│   ├── .env.example
│   ├── Dockerfile
│   ├── jest.config.js
│   ├── package.json
│   ├── package-lock.json
│   ├── src/
│   │   ├── app.js
│   │   ├── server.js
│   │   ├── config/
│   │   ├── controllers/
│   │   ├── middleware/
│   │   ├── models/
│   │   ├── routes/
│   │   ├── scripts/
│   │   └── services/
│   └── tests/
│       └── helpers/
└── frontend/
    ├── .env.example
    ├── .gitignore
    ├── .oxlintrc.json
    ├── index.html
    ├── package.json
    ├── package-lock.json
    ├── vite.config.js
    ├── public/
    └── src/
        ├── api.js
        ├── App.css
        ├── App.jsx
        ├── index.css
        ├── main.jsx
        ├── assets/
        ├── components/
        └── pages/
```

## Design Decisions, Limitations, and Future Work

- **Dependency injection in `createApp({ ai, cache })`:** Separates HTTP wiring from external connections so tests run fast and deterministically with fakes.
- **On-demand summaries instead of stored summaries:** Summaries are computed from the latest 30 issue strings and cached for 5 minutes rather than persisted on every write, avoiding redundant LLM calls.
- **Fail-open Redis vs. strict rate limiting:** Availability was prioritized over strict quota enforcement when Redis is unreachable; an in-memory fallback limiter could be added if strict enforcement is required during Redis outages.
- **Limitations:** Render free-tier cold starts; Gemini free-tier quotas can throttle bursts; LLM-generated aspect names (e.g. `"shipping"` vs. `"delivery"`) are not yet normalized against a canonical dictionary.
- **Future work:** Canonical aspect synonym mapping, time-series sentiment trend charts, CSV feedback import, and Redis-backed spike alerts.

## Troubleshooting

1. **MongoDB `querySrv ENOTFOUND` / DNS error locally:** Some local networks block SRV DNS lookups for `mongodb+srv://`. Switch `MONGO_URI` to the standard non-SRV `mongodb://` connection string from Atlas.
2. **`REDIS_URL` connection failure:** Ensure `REDIS_URL` starts with `redis://` (or `rediss://` for TLS, e.g. Upstash/Redis Cloud). If Redis is unreachable, AspectLens logs a warning and continues without caching.
3. **Gemini API returns `404`:** Verify `LLM_MODEL` in `backend/.env` matches an active Gemini model name supported by `v1beta/models/{model}:generateContent` (such as `gemini-2.5-flash`).
4. **CORS errors in the browser:** Confirm `FRONTEND_URL` in `backend/.env` matches the exact origin (protocol, host, and port, without a trailing slash) of the running Vite or Vercel app.
5. **First request on Render takes 30–60 seconds:** Free-tier Render instances spin down after inactivity; subsequent requests respond normally once awake.
