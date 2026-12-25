# LIFELINE — Project State

Last updated: 2026-12-25.

## Status

**Complete, runnable first release (1.0.0).** All required modules and three original features are implemented end to end. TypeScript checks, production build and all 14 API tests pass. AI mode is verified against a local mock OpenAI-compatible provider. The production server was started, the UI was exercised in the embedded browser, and screenshots of the dashboard, Decision Studio and Assistant (dark and light) were reviewed.

- Git branch: `main`; first milestone commit `e6b9a85`. AI-mode test coverage and doc updates are in a follow-up commit.
- Active local preview: `http://127.0.0.1:8787` (production build, served by `npm start`; background process may stop when the desktop app closes).
- Live hosted AI provider calls are **not verified** — no AI credentials were available in the build environment. AI mode itself, demo/local mode and all AI error paths were verified (AI mode against a local mock provider).

## How to run

```bash
npm install
npm run dev            # API 127.0.0.1:8787 + web 127.0.0.1:5173
# or
npm run build && npm start   # production build + API on 127.0.0.1:8787
```

- Demo workspace: click **Explore the demo workspace** on the login screen (`demo@lifeline.app`, user id `demo-user-0001`). It is one shared demo account — anyone with access sees and edits the same sample data. The demo account has no usable password login; it is entered through the demo button.
- Real accounts: register with name, email and password (8+ characters, at least one letter and one digit).

## What is implemented

### Required modules

| Module | Frontend | Backend | Notes |
| --- | --- | --- | --- |
| Intelligent dashboard | `src/pages/DashboardPage.tsx` | `GET /api/dashboard`, `POST /api/briefing`, `server/overview.ts` `buildDashboard`, `server/briefing.ts` | Today's tasks, briefing, weekly chart, upcoming deadlines, progress ring, alerts, habits, finance. Briefing auto-generates if absent. |
| AI assistant | `src/pages/AssistantPage.tsx` | `server/routes/assistant.ts`, `server/ai.ts` | Honest demo mode when unconfigured; real OpenAI-compatible chat with task/note proposals that require Apply; clear chat. |
| Tasks | `src/pages/TasksPage.tsx`, `TaskFormModal.tsx` | `server/routes/tasks.ts` | CRUD, recurring completion creates next task, list / Kanban / month calendar, filters, deep links. |
| Energy-aware planner | `src/pages/PlannerPage.tsx` | `server/planner.ts`, `GET /api/planner` | Transparent assumptions, unscheduled reasons, conflicts, pin/unpin, lock-in plan. Uses client-supplied date. |
| Notes | `src/pages/NotesPage.tsx` | `notesRouter` in `server/routes/tasks.ts`, `POST /api/notes/:id/summarize` | Markdown editor/preview, tags, pin, task link, AI summary when configured; clear 503 in demo mode. |
| Finance | `src/pages/FinancePage.tsx` | `server/routes/life.ts` finance endpoints | Manual transactions, budgets, charts, warnings, report, no bank connections, explicit "not financial advice". |
| Habits | `src/pages/HabitsPage.tsx` | `server/routes/life.ts` habit endpoints | Daily toggle, streaks, weekly targets, last 7 days, milestones. |
| Documents | `src/pages/DocumentsPage.tsx` | `server/routes/documents.ts`, `server/extract.ts` | Upload PDF/DOCX/TXT/MD/CSV/JSON (10 MB), local extraction, AI analyze when configured, download text, idempotent action→task, delete file. |
| Global search | `CommandPalette.tsx` (⌘/Ctrl+K) | `GET /api/search` | Searches tasks, notes, documents, transactions, habits; quick nav/actions. LIKE wildcards escaped. |
| Notification centre | `Topbar.tsx`, `NotificationsPage.tsx` | `server/notifications.ts`, `server/overview.ts` | Dedupe per record/day, unread counts, mark one/all read, per-user isolation. |
| Auth & validation | `LoginPage.tsx`, `AuthContext.tsx` | `server/routes/auth.ts`, `server/auth.ts`, `server/security.ts`, `server/validation.ts` | scrypt hashes, hashed session tokens in HttpOnly cookie, ownership checks, zod validation, rate limits. |
| Settings | `src/pages/SettingsPage.tsx` | `GET/PUT /api/settings`, `server/routes/assistant.ts` AI status/test | Work window, energy profile, daily focus, currency; AI setup snippets/status/test; account, theme, privacy. |

### Original features

1. **Rhythm Planner** (`server/planner.ts`, `PlannerPage.tsx`) — deterministic energy-aware scheduling with explicit assumptions, unscheduled/overdue lists, pinned conflicts and lock-in.
2. **Decision Studio** (`server/routes/decisions.ts`, `src/pages/DecisionsPage.tsx`, `src/lib/decisions.ts`) — weighted matrix, live leader/close-call, one-at-a-time sensitivity, journal/reflection, note/task export.
3. **Lifeboat** (`server/lifeboat.ts`, `LifeboatPage.tsx`) — urgency triage with protected priorities, rescue budget, load-balanced deferral dates across 5 working days, checkbox confirmation before applying.

### Design system

- Dark-first premium UI with optional light theme (`src/index.css`, CSS variables + Tailwind v4 `@theme inline` tokens). Theme persisted in `localStorage` and applied before paint by `public/theme-init.js`.
- Reusable classes: `card`, `btn` variants, `input`/`textarea`/`select`, `badge` variants, `icon-tile` variants, `chip`, `kbd`, `skeleton`, `modal-*`, `markdown`, `range`, `progress-*`, `nav-link`, `toast`, `page-*`.
- Reusable components: layout (`AppShell`, `Sidebar`, `Topbar`, `CommandPalette`), UI (`Modal`, `ConfirmDialog`, `PageHeader`, `EmptyState`, `SegmentedControl`, `ProgressRing`, `Markdown`, `Brand`), charts (`MiniBars`, `GroupedBars`, `Donut`).
- Fonts bundled locally through `@fontsource`: Manrope Variable and Instrument Serif. Icons from `lucide-react`.
- Loading skeletons, retryable error cards, empty states, responsive grids, reduced-motion support.

## Verification record

All of these were run on the build machine (macOS, Node 24.10.0, npm 11.6.0):

| Check | Result |
| --- | --- |
| `npx tsc -p tsconfig.server.json --noEmit` | Exit 0 |
| `npx tsc -p tsconfig.json --noEmit` | Exit 0 |
| `npm run build` | Exit 0; 2538 modules transformed; JS bundle 782.5 kB (gzip 214.8 kB) with a Vite chunk-size warning only |
| `npm test` | **14 / 14 pass** (≈1.2 s): auth/session, demo seed/dashboard, tasks, notes, settings+planner, finance, habits, lifeboat, decisions, documents, search, assistant/briefing, notifications, AI mode with a local mock provider |
| AI mode mock-provider test | Local HTTP mock of `POST /v1/chat/completions` verifies: status hides the key; connection test sends bearer key + model; Assistant returns a real-mode reply with sanitized proposals (invalid fields clamped, empty/unknown actions dropped) that are saved only on Apply; double Apply returns 409; note summary accepts structured content; document analysis handles fenced JSON and retries without `response_format` after a 400; AI briefing is stored as `ai`; provider 401/429 map to clear errors with the key redacted; failed analysis keeps the previous result; briefing falls back to local mode with a notice |
| `npm start` smoke | `GET /api/health` → 200 `{ok:true,database:true}`; `GET /` → 200 HTML; `GET /decisions` → 200 HTML (SPA fallback); `/theme-init.js` and JS asset → 200; CSP header present |
| Browser render sweep | Logged in through demo; `/tasks`, `/planner`, `/lifeboat`, `/notes`, `/finance`, `/habits`, `/documents`, `/assistant`, `/decisions`, `/notifications`, `/settings`, `/nope` (404 page) all rendered non-empty content with **no runtime errors**. Decision detail `/decisions/demo-decision-track` rendered with editor and live analysis. |
| Browser interactions | Assistant: clicked prompt → message sent → scripted demo reply labelled "Demo mode" shown → "Clear chat" + confirm cleared history. Theme toggle: switched to light (body background `rgb(243, 241, 235)`, `localStorage` `light`), restored dark. Screenshots reviewed for Dashboard, Decision Studio and Assistant (dark + light). |
| Browser console/network | Only expected 401 on `/api/auth/me` before login; all app/API requests after login returned 200/201. |

### Bugs found and fixed during verification

- `GET /api/assistant/messages` returned 500 (`no such column: rowid`) because the outer query ordered by `rowid` without selecting it from the subquery. Fixed by selecting `rowid AS seq` inside and ordering by `seq` outside.
- Production `GET /` returned 500 when the project directory contained a dot segment (`~/.config/...`): `res.sendFile` treats `.config` as a dotfile path part. Fixed with root-relative `sendFile('index.html', { root: distDir })`. Deep routes and assets now return 200.
- Habit test expectation corrected: unchecking today's log removes it, so longest streak is 1 when only yesterday remains. This is the intended streak semantics (based on stored check-ins).

### Not verified / not available

- **Live hosted AI providers:** no credentials were present, so no real OpenAI/OpenRouter/Groq/Ollama endpoint was called. All AI request/response paths are exercised against a local mock OpenAI-compatible server in the test suite (see above). Run Settings → AI setup → Test connection, then try the Assistant, note summary, document analysis and briefing refresh with a real key to confirm provider-specific behaviour (for example, JSON-mode support).
- Password reset / email verification: not built.
- Bank connections: not built by design.
- Mobile/tablet breakpoints beyond the responsive classes and initial narrow-viewport snapshot; not every modal, dropdown or drag interaction was clicked through in the browser (backend flows are covered by API tests).
- Accessibility audit with a screen reader: not run. Basic semantic labels, focus-visible styles and reduced-motion handling are implemented.

## Key architecture decisions

- **Stack:** React 19 + TypeScript + Vite 8 + Tailwind CSS 4; Express 5 + TypeScript; `node:sqlite` (`DatabaseSync`) for local-first storage; no ORM and no external chart library. Zod 4 for validation; multer 2 memory uploads; unpdf + mammoth for text extraction.
- **Shared types:** `shared/types.ts` is the API contract; backend mappers convert snake_case rows to camelCase.
- **Local-first dates:** client passes `today=YYYY-MM-DD` where the definition of "today" matters so the UI and server agree in the user's timezone. Server seed uses its local date, and the sample data is generated relative to that date.
- **AI is env-only:** `AI_PROVIDER`, `AI_API_KEY`, `AI_MODEL`, `AI_BASE_URL`; status endpoint never returns the key. Real AI never silently invents success; demo outputs are labelled everywhere (`.demo` flag, badges, banner).
- **Single shared demo account:** `demo-user-0001` seeded once; demo entry endpoint creates a session. UI warns that demo data is shared.
- **Sessions:** 30-day random token, SHA-256 hash stored in `sessions`; cookie `lifeline_session` HttpOnly, SameSite=Lax, Secure only when `COOKIE_SECURE=true`.
- **Security headers:** Helmet in production with CSP `script-src 'self'`, `style-src 'self' 'unsafe-inline'`, fonts/images self/data/blob; theme init external file to avoid inline scripts.
- **SPA fallback:** root-relative sendFile so dot-prefixed workspace paths work.
- **Single JS bundle:** Vite reports a >500 kB chunk warning. Acceptable for a local-first app; route-level lazy loading is a possible later optimisation.
- **No migrations yet:** schema uses `CREATE TABLE IF NOT EXISTS`; reset the dev DB to change schema. `data/*.db*` and `data/uploads/*` are gitignored (`.gitkeep` kept).

## Demo seed highlights (relative to server's local today)

- User: Maya Chen (`demo@lifeline.app`), demo workspace.
- Tasks: urgent `Prepare slides for Client Pitch` pinned today 09:00–10:30 (in progress); overdue `Pay electricity bill` (−2 days) and `Book dentist appointment` (−1 day); due today `Send project status update to mentor`, `Review statistics problem set`, `Check inbox and calendar` (done); upcoming essay (+2 days), weekly review (+3 days, weekly recurring), case study (+4 days), standup notes (+1 day), etc.
- Finance: six months of transactions and budgets in Indian rupees (INR), including Food (warning at ~88–91% depending on date/seed) and Shopping (over budget).
- Habits: 5 habits with recent check-in history (Morning movement, Deep work block, Read 20 pages, Drink water, Evening stretch).
- Decisions: open `Which specialization track should I choose?` (3 options, 4 weighted criteria) and decided `Morning routine experiment` with reflection.
- Document: `Project Atlas - Client Brief.md` with extracted summary/key points/actions.
- Users can freely edit demo data; changes persist in the local database.

## Known limitations and honest gaps

- No email/password-reset flow or email/push notifications.
- Shared demo workspace; no per-visitor demo reset button (reset by deleting the DB while the server is stopped).
- AI features need external provider credentials and were not tested live here. Document AI analysis and note summaries require AI; without it they return a clear 503; briefings fall back to local rules.
- Documents: text-layer only; scanned/image PDFs need OCR (not built); DOCX/PDF extraction quality depends on source; max 10 MB, 200,000 chars (truncation noted in extractionNote).
- Finance: manual entries only, single display currency (Indian rupees by default, other currencies selectable), no currency conversion, no bank sync, no investment/tax advice. Report is informational.
- Notifications: generated when notifications are fetched / dashboard is refreshed, deduped per day. Task alerts for completed tasks are not retroactively removed from the notification list.
- Rate limiting is in-memory per process; not suitable for multi-instance deployment. Server binds to 127.0.0.1 by default; remote exposure needs a reverse proxy, HTTPS and `COOKIE_SECURE=true`.
- `node:sqlite` prints an ExperimentalWarning on Node 24 and requires a recent Node version.
- No backup/export/import feature. There is a single startup migration (`PRAGMA user_version = 1`) that switches the old USD default to INR and rescales the demo ledger; a general schema migration system is not built. Back up by copying `data/lifeline.db*` and `data/uploads/` while the server is stopped.
- Lifeboat and Planner are rule-based and explain themselves; they are not optimal solvers or medical/financial advice.

## Suggested next steps

1. Run a manual live check against at least one hosted provider and one local Ollama model.
2. Add per-visitor demo reset or isolated temporary demo workspaces.
3. Add data export/import (JSON archive) and an explicit schema migration mechanism.
4. Add password reset with a local email/provider integration if the product moves beyond local-first use.
5. Lazy-load routes to reduce the initial JS bundle; add more automated UI tests for modals, forms and keyboard flows.
6. Add OCR or a clear document "no text layer" upload warning before upload.
7. Add optional notification preferences and quiet hours.

## Important files

- Server entry/setup: `server/index.ts`, `server/app.ts`, `server/db.ts`, `server/seed.ts`.
- Core logic: `server/planner.ts`, `server/lifeboat.ts`, `server/briefing.ts`, `server/ai.ts`, `server/extract.ts`, `server/notifications.ts`, `server/routes/decisions.ts` (`analyzeDecision`).
- Routes: `server/routes/{auth,tasks,life,documents,assistant,decisions,overview}.ts`.
- Contract and validation: `shared/types.ts`, `server/validation.ts`, `server/errors.ts`.
- Frontend entry: `src/main.tsx`, `src/App.tsx`, `src/index.css`.
- Pages: `src/pages/*.tsx` (13 pages + NotFound).
- Client utilities: `src/lib/{api,dates,format,navigation,decisions}.ts`.
- Tests: `tests/api.test.ts`.
- Docs: `README.md`, `DEVELOPMENT.md`, `CHANGELOG.md`, `PROJECT_STATE.md`, `.env.example`.

## Secrets and environment

- `.env` is gitignored and was never committed. No real API keys are present in the repository or documentation. `.env.example` contains placeholders only.
- The preview run created `data/lifeline.db` (gitignored) and demo chat messages were cleared after the interaction test; the demo briefing and notification read state may remain in the local DB from the preview.
- If `.env` is created later, restart the server and check Settings → AI setup.
