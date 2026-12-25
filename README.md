# LIFELINE

**Your life, organized. Your problems, solved.**

LIFELINE is a local-first, AI-powered personal command centre. It brings tasks, a calendar, an energy-aware planner, Markdown notes, manual finance, habits, documents, decisions and an assistant into one calm workspace.

The app is full-stack: React 19 + TypeScript + Vite + Tailwind CSS on the frontend, Node + Express + TypeScript + SQLite on the backend. Data stays on your machine in a local SQLite database. AI is optional; when no model is connected, LIFELINE runs in a clearly labelled demo / local mode and never pretends a model answered.

## Contents

- [Screenshots](#screenshots)
- [Quick start](#quick-start)
- [What is inside](#what-is-inside)
- [AI modes](#ai-modes)
- [Tech stack](#tech-stack)
- [Repository layout](#repository-layout)
- [Scripts](#scripts)
- [Environment variables](#environment-variables)
- [Security and privacy](#security-and-privacy)
- [Project docs](#project-docs)

---

## Screenshots

Captured from the demo workspace in dark mode at 1440 × 1000.

**Dashboard** — the daily briefing, today’s tasks, progress and priority alerts.

![LIFELINE dashboard showing the daily briefing, today's tasks, daily progress and priority alerts](docs/screenshots/dashboard.png)

**Rhythm Planner** — weekly workload, energy rhythm and the suggested day plan.

![LIFELINE Rhythm Planner showing the weekly workload strip, today's plan and energy rhythm](docs/screenshots/planner.png)

**Decision Studio** — weighted options with live analysis, close-call warning and sensitivity checks.

![LIFELINE Decision Studio showing weighted options, live analysis and sensitivity checks](docs/screenshots/decision-studio.png)

---

## Quick start

Requirements: **Node 24** (tested on Node 24.10.0 / npm 11.6.0) and npm. The server uses Node's built-in `node:sqlite` module.

```bash
npm install
cp .env.example .env      # optional: works without a .env file
npm run dev               # API on 127.0.0.1:8787, web on 127.0.0.1:5173
```

Open **http://127.0.0.1:5173**.

On the login screen you can:

- **Create account** with name, email and a password of at least 8 characters containing a letter and a number.
- **Sign in** with an existing account on this server.
- **Explore the demo workspace** with one click. It loads sample data (Maya Chen) with dates relative to today. The demo workspace is shared by everyone who opens it, so do not put private information in it; create your own account for private data.

Your accounts, tasks, uploads, SQLite database and `.env` file stay on your machine. They are ignored by Git and are not pushed to GitHub.

### Production-style run

```bash
npm run build
npm start                 # serves API + built frontend on http://127.0.0.1:8787
```

Set `COOKIE_SECURE=true` in `.env` only when you serve the app over HTTPS. `NODE_ENV=production` enables Helmet's Content Security Policy; `npm start` sets it automatically.

---

## What is inside

### Core modules

| Module | What it does |
| --- | --- |
| **Dashboard** | Greeting, daily briefing, today's tasks, weekly completions, upcoming deadlines, daily progress, habits, spending summary, priority alerts and pending activities. The briefing is generated on first load and can be refreshed. |
| **Tasks** | Full CRUD with priority, due date/time, category, estimate, energy type, recurrence (daily / weekly / monthly), planned date/time, sub-steps or detail, plus list, Kanban board and month calendar views. Completing a recurring task creates the next occurrence. |
| **Rhythm Planner** | Energy-aware day and week planner. Builds a suggested schedule from deadlines, priorities, your work window, lunch break, energy profile and focus cap. Shows assumptions, unscheduled work, overdue tasks and conflicts. Supports pinning blocks and locking in a day plan. |
| **Lifeboat** | Original overwhelm triage. Scores overdue and due-today work, protects up to three priorities inside a rescue budget and balances deferral dates across the next five working days. Nothing changes until you review the checkboxes and apply. |
| **Notes** | Markdown editor with live preview, tags, pinning, categories, optional task links and AI summary when a model is configured. |
| **Finance** | Manual income and expense tracking, monthly budgets, spending-by-category chart, six-month income/expense history, monthly written report, budget warnings and over-budget alerts. Amounts default to Indian rupees (INR) with Indian digit grouping (for example ₹1,23,456.78). No bank connections and no financial advice. |
| **Habits** | Daily check-ins, weekly targets, current and longest streaks, last-seven-days strip, weekly progress and milestones computed from real check-in history. |
| **Documents** | Upload PDF, DOCX, TXT, Markdown, CSV or JSON files (up to 10 MB). Extracts text, builds a local summary, key points and action items, optionally analyzes with AI, and converts action items into tasks without duplicates. |
| **Decision Studio** | Original weighted decision journal. Define options, criteria and weights, rate each option, see live weighted scores, gap, close-call warning and sensitivity analysis. Record a decision, add a reflection and review date, and export the reasoning to a Markdown note or an action task. |
| **Assistant** | Chat interface that answers in plain language. When AI is configured it proposes tasks and notes as cards that are saved only after you click Apply. With no model it gives clearly labelled scripted demo replies and generates no actions. |
| **Global search** | `⌘K` / `Ctrl+K` command palette searches tasks, notes, documents, transactions, habits and decisions, plus quick navigation and creation actions. |
| **Notifications** | In-app notification centre for overdue tasks, deadlines due today/tomorrow, open habits, budgets at 80%+ or over limit, and system messages. Alerts are deduplicated per day and per record. |
| **Settings** | Planning rhythm (work window, energy per part of day, daily focus target, display currency — INR by default), AI setup guidance and connection test, account card, dark/light appearance, privacy notes. |

### Three original features

1. **Rhythm Planner** — an energy-aware scheduler that explains itself. Every suggestion shows its assumptions, lists what did not fit and flags overlaps or blocks outside work hours. You can pin tasks yourself and lock in a plan for a day.
2. **Decision Studio** — a weighted decision matrix with live scoring, close-call detection, one-at-a-time sensitivity analysis ("removing this criterion changes which option leads"), a decision journal with recorded choice and reflection, and exports to a Markdown note or action task.
3. **Lifeboat** — an overwhelm triage mode. Instead of showing a longer list, it picks what to protect today within a realistic rescue budget and spreads the rest across the next working days with load balancing. You approve every change before it is applied.

---

## AI modes

LIFELINE has two honest modes:

- **Demo / local mode (default)** — no model is configured. The Assistant replies with scripted previews labelled "Demo mode". Note summaries return a clear error. Document analysis uses local extraction rules. The Daily Briefing uses a local template and is labelled "Local rules · AI off". No fake AI output is produced.
- **AI mode** — configure an OpenAI-compatible provider in the server environment. The Assistant, note summaries, document analysis and the Daily Briefing use the model. If a live call fails, the error is shown (Assistant, note summary, document analysis) and the Daily Briefing falls back to local logic with a visible notice. Uploading a document uses local extraction and local analysis; AI analysis runs only when you click Analyze.

Add provider settings to `.env` and restart the server:

```dotenv
AI_PROVIDER=openai
AI_API_KEY=sk-your-key-here
AI_MODEL=gpt-4o-mini
```

Supported `AI_PROVIDER` values:

| Provider | Default base URL | Default model | Key |
| --- | --- | --- | --- |
| `openai` | `https://api.openai.com/v1` | `gpt-4o-mini` | Required |
| `openrouter` | `https://openrouter.ai/api/v1` | `openai/gpt-4o-mini` | Required |
| `groq` | `https://api.groq.com/openai/v1` | `llama-3.3-70b-versatile` | Required |
| `ollama` | `http://127.0.0.1:11434/v1` | `llama3.2` | Not required |
| `custom` | `AI_BASE_URL` | `AI_MODEL` | Optional |

Override defaults with `AI_MODEL` and `AI_BASE_URL`. Settings → AI setup shows copyable snippets, the current server-side status (provider, model, key present — never the key itself) and a Test connection button.

**Privacy:** when AI mode is on, your prompt and the workspace context LIFELINE includes (open task titles, dates, energy settings, recent note titles, or document/note content for those features) are sent to the provider you configured. API keys are read only by the server and are never returned to the browser.

> AI mode is exercised in the test suite against a local mock OpenAI-compatible server: connection test, Assistant reply with proposals and Apply, note summary, document analysis (including a model that rejects JSON mode), Daily Briefing, provider errors and key redaction. No live hosted provider was called while building this project because no credentials were available. Use Settings → AI setup → Test connection after adding a key.

---

## Tech stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS 4, react-router-dom 7, lucide-react icons, react-markdown + remark-gfm, @fontsource Manrope + Instrument Serif.
- **Charts:** custom HTML/SVG/CSS components (no charting dependency).
- **Backend:** Node 24, Express 5, built-in `node:sqlite` (`DatabaseSync`), zod validation, multer memory uploads, unpdf (PDF text), mammoth (DOCX text), helmet, dotenv, tsx.
- **Storage:** SQLite database at `data/lifeline.db`; uploaded files in `data/uploads/` with generated names. Both are gitignored.
- **Tests:** Node's built-in test runner via `node --import tsx --test tests/api.test.ts` (14 end-to-end API tests against a temporary database, including AI mode against a local mock provider).

---

## Repository layout

```text
server/            Express API, SQLite setup, planner, Lifeboat, briefing and AI client
shared/            Shared TypeScript types used by the server and the web app
src/               React web app: pages, components, contexts, styles and helpers
public/            Static files served by Vite (theme bootstrap and favicon)
tests/             End-to-end API tests using node:test
docs/screenshots/  Screenshots used in this README
index.html         Vite HTML entry point
package.json       Dependencies and npm scripts
.env.example       Environment variable template (copy to .env)
README.md          Project overview and setup guide
DEVELOPMENT.md     Architecture notes, API map and testing guide
PROJECT_STATE.md   Current status, decisions and known limitations
CHANGELOG.md       Release history
```

Local runtime files are not part of the repository: `node_modules/`, `dist/`, `data/lifeline.db*`, uploaded documents in `data/uploads/` (except `.gitkeep`) and `.env`.

---

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Run API (`tsx watch server/index.ts`) and Vite dev server together on 127.0.0.1:8787 and 127.0.0.1:5173. `/api` is proxied to the API. |
| `npm run dev:server` | API only, with watch. |
| `npm run dev:web` | Vite only. |
| `npm run build` | Type-check-free Vite production build into `dist/`. |
| `npm start` | Production mode: Express serves `dist/` and the API on 127.0.0.1:8787. Run `npm run build` first. |
| `npm run typecheck` | TypeScript check for frontend (`tsconfig.json`) and server (`tsconfig.server.json`). |
| `npm test` | Run `tests/api.test.ts` against a temporary SQLite database and a local mock AI server. No external AI calls are made. |
| `npm run check` | `typecheck` + `build` + `test`. |

---

## Environment variables

Copy `.env.example` to `.env`. Never commit `.env`.

| Variable | Default | Notes |
| --- | --- | --- |
| `PORT` | `8787` | API / production web port. Binds to 127.0.0.1. |
| `NODE_ENV` | `development` | `production` serves `dist/` and enables CSP. |
| `COOKIE_SECURE` | `false` | Set `true` only behind HTTPS. |
| `APP_ORIGIN` | `http://localhost:5173` | Sent as HTTP-Referer to OpenRouter. |
| `LIFELINE_DATA_DIR` | `./data` | Base data folder. |
| `LIFELINE_DB_PATH` | `./data/lifeline.db` | SQLite file path. |
| `LIFELINE_UPLOADS_DIR` | `./data/uploads` | Uploaded document files. |
| `AI_PROVIDER` | `openai` | `openai`, `openrouter`, `groq`, `ollama` or `custom`. |
| `AI_API_KEY` | empty | Required for hosted providers. Never exposed to the client. |
| `AI_MODEL` | provider default | Override the model name. |
| `AI_BASE_URL` | provider default | Override the OpenAI-compatible base URL. |

---

## Security and privacy

- Passwords are hashed with scrypt and a random salt; plain-text passwords are never stored. Login uses timing-safe comparison and a dummy hash for unknown emails.
- Sessions use a random 256-bit token. Only its SHA-256 hash is stored in the database. The raw token is sent in an `HttpOnly`, `SameSite=Lax` cookie (`lifeline_session`), with `Secure` when `COOKIE_SECURE=true`.
- Every API route except health and auth requires a valid session. Every query and mutation is scoped to the signed-in user.
- Every write is validated with zod schemas (types, lengths, dates, times, enums, ranges). Errors return `{ error: { code, message, details? } }`.
- Rate limits (in memory, per process) cover register, login, demo access, assistant messages, briefings, note summaries, AI connections, searches and document AI calls.
- Uploads: one file, 10 MB limit, extension allow-list, memory storage first, generated filename on disk, never served from a public URL. Deleting a document removes its stored file and keeps tasks created from it.
- Helmet headers are enabled; in production a Content Security Policy restricts scripts to `'self'` (theme initialisation lives in `public/theme-init.js`, outside React).
- Finance is fully manual. There are no bank connections and the report is explicitly information only, not financial advice.

**Not in this build:** password reset / email verification (no mail service), email or push notifications, two-factor auth, data export/import, multi-user admin, bank sync, OCR for scanned PDFs, real-time collaboration. See `PROJECT_STATE.md` for the full limitation list.

---

## Project docs

- [`PROJECT_STATE.md`](PROJECT_STATE.md) — current status, decisions, verification record, limitations and next steps.
- [`DEVELOPMENT.md`](DEVELOPMENT.md) — development workflow, structure, API map, testing and conventions.
- [`CHANGELOG.md`](CHANGELOG.md) — release history.
