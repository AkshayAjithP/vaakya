# Akshara Spudatha — AI Grammar Correction & Writing Assistant

Akshara Spudatha is a full-stack AI writing assistant built with **React + TypeScript + Tailwind CSS** and **Python + FastAPI + PostgreSQL**, powered by **OpenRouter** for structured grammar correction, multi-tone rewriting, text transformations, and educational grammar explanations.

---

## Features

- **Grammar Correction**: Independent `Grammar Only` output preserving original meaning, facts, and structure, paired with 8 selectable writing tones (`Natural`, `Simple`, `Polite`, `Professional`, `Formal`, `Casual`, `Concise`, `Friendly`).
- **Advanced Text Transformations**:
  - **Rephrase** (3 distinct alternatives)
  - **Shorten** (3 concise alternatives)
  - **Expand** (2 elaborated alternatives)
  - **Improve Clarity** (3 clarity-focused alternatives)
  - **Custom Instructions** (3 tailored alternatives with prompt-injection separation)
- **Explain Corrections**: Educational breakdown of what changed, why, category, and applicable grammar rule.
- **Authentication & Personalization**:
  - Argon2id password hashing + `HttpOnly` `SameSite=Lax` session cookies with server-side revocation.
  - Private **Correction History** (search, filter by operation, sort, delete).
  - **Saved Results** (bookmark, search, copy, delete).
  - **User Preferences** (preferred tones, default mode, preferred model, UI toggles) & **AI Usage Summary**.

---

## Technology Stack

- **Frontend**: React 19, Vite, TypeScript, Tailwind CSS, Lucide React
- **Backend**: Python 3.13, FastAPI, Pydantic v2, SQLAlchemy 2.0, Alembic, `httpx`, `argon2-cffi`
- **Database**: PostgreSQL 17 (local) / Neon PostgreSQL (production target)
- **AI Integration**: OpenRouter Chat Completions API (with structured JSON outputs & mock mode for offline tests)

---

## Project Architecture

```text
akshara-spudatha/
├── .gitignore
├── README.md
├── backend/
│   ├── .env.example
│   ├── alembic.ini
│   ├── alembic/                  # Database migrations
│   ├── pyproject.toml
│   ├── requirements.txt
│   ├── app/
│   │   ├── main.py               # FastAPI app & router registration
│   │   ├── core/                 # Settings & Argon2id/session security
│   │   ├── db/                   # SQLAlchemy 2.0 engine, session, ORM models
│   │   ├── prompts/              # Grammar, tone, batch, explanation, transformation prompts
│   │   ├── providers/            # MockCorrectionProvider & OpenRouterProvider
│   │   ├── schemas/              # Pydantic request/response schemas
│   │   ├── services/             # Validation, correction, transformation, explanation, auth, persistence
│   │   └── api/routes/           # REST endpoints (/api/v1/*)
│   └── tests/                    # Pytest suite (unit, API, OpenRouter mock, PostgreSQL)
└── frontend/
    ├── .env.example
    ├── package.json
    ├── vite.config.ts
    └── src/
        ├── components/           # Reusable UI components
        ├── pages/                # WritingStudio, HistoryPage, SavedPage, PreferencesPage
        ├── hooks/                # Reusable React hooks
        ├── services/             # Typed API client
        ├── types/                # TypeScript interfaces
        └── utils/                # Tone metadata & constants
```

---

## Local Setup

### 1. Database Setup (PostgreSQL)

Ensure PostgreSQL is running, then create the development and test databases:

```bash
createdb akshara_spudatha
createdb akshara_spudatha_test
```

### 2. Backend Setup

```bash
cd backend
cp .env.example .env
# Edit backend/.env with your DATABASE_URL, AUTH_SECRET_KEY, and OPENROUTER_API_KEY
uv venv .venv
uv pip install --python .venv/bin/python -r requirements.txt
.venv/bin/alembic upgrade head
```

### 3. Frontend Setup

```bash
cd frontend
cp .env.example .env
npm install
```

---

## Environment Variables

### Backend (`backend/.env`)

| Variable | Description | Default / Example |
|---|---|---|
| `APP_NAME` | Application name | `Akshara Spudatha` |
| `ENVIRONMENT` | Environment (`development`, `production`) | `development` |
| `CORS_ORIGINS` | Comma-separated allowed origins | `http://localhost:5173,http://127.0.0.1:5173` |
| `OPENROUTER_API_KEY` | OpenRouter API key (keep secret) | `""` |
| `OPENROUTER_MODEL` | Default OpenRouter model ID | `openai/gpt-4o-mini` |
| `USE_MOCK_AI` | Use deterministic mock provider (`true`/`false`) | `false` |
| `DATABASE_URL` | PostgreSQL connection string | `postgresql+psycopg://postgres:postgres@localhost:5432/akshara_spudatha` |
| `AUTH_SECRET_KEY` | Secret key for HMAC session token hashing | `change-me-in-production` |
| `AUTH_COOKIE_SECURE` | Set `true` over HTTPS in production | `false` |

### Frontend (`frontend/.env`)

| Variable | Description | Default |
|---|---|---|
| `VITE_API_BASE_URL` | Backend API base URL | `/api/v1` |

---

## Running Locally

**Backend** (from `backend/`):
```bash
.venv/bin/uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

**Frontend** (from `frontend/`):
```bash
npm run dev
```

Open `http://127.0.0.1:5173/`.

---

## Testing

**Backend** (from `backend/`, runs offline mock AI + real PostgreSQL test DB):
```bash
USE_MOCK_AI=true .venv/bin/pytest -v
```

**Frontend** (from `frontend/`):
```bash
npm run build
```

---

## Git Branching Strategy

- `main` — Stable, release-ready code
- `develop` — Ongoing integration and development
- `feature/*` — Individual feature branches branched from `develop`
