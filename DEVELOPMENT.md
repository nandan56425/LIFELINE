# Development guide

This guide is for working on LIFELINE locally. For the product overview and quick start, see [`README.md`](README.md).

## Requirements

- Node 24.x (tested with Node 24.10.0 and npm 11.6.0). The server imports `node:sqlite`, so an older Node without it will fail.
- No external database, cache, queue or cloud service is required.

```bash
npm install
npm run dev
```

- API: http://127.0.0.1:8787 (Express, `tsx watch`)
- Web: http://127.0.0.1:5173 (Vite, proxies `/api` to 8787)
- Default data: `data/lifeline.db` and `data/uploads/` (gitignored)

For a production-style check:

```bash
npm run build
npm start      # http://127.0.0.1:8787
```

`npm start` sets `NODE_ENV=production`, serves `dist/`, enables the Helmet CSP and enables SPA fallback for client-side routes.

## Scripts and checks

| Command | What it checks |
| --- | --- |
| `npm run typecheck` | `tsc -p tsconfig.json --noEmit` (src + shared) and `tsc -p tsconfig.server.json --noEmit` (server + shared). |
| `npm run build` | Vite production build into `dist/`. Shows a chunk-size warning for the single entry bundle (expected; not an error). |
| `npm test` | 14 API tests against a temporary DB and upload dir. AI env is forced empty for the no-AI tests; the final test starts a local mock OpenAI-compatible server and resets the env afterwards. |
| `npm run check` | Runs typecheck, build and tests in sequence. |

Run `npm run check` before finishing a change that touches server and client together. For a small UI-only change, `npx tsc -p tsconfig.json --noEmit` is the quick check.

## Environment

`.env` is read by `dotenv/config` at the top of `server/app.ts`. Existing environment variables take priority over `.env` (dotenv does not overwrite set values), which is how tests force AI off.

| Variable | Used by | Notes |
| --- | --- | --- |
| `PORT` | `server/index.ts` | Default `8787`; invalid values fall back to 8787. |
| `NODE_ENV` | `server/app.ts`, `server/index.ts` | `production` enables static serving and CSP. |
| `COOKIE_SECURE` | `server/auth.ts` | `true` adds the `Secure` flag to the session cookie. Only use with HTTPS. |
| `APP_ORIGIN` | `server/ai.ts` | `HTTP-Referer` sent to OpenRouter. |
| `LIFELINE_DATA_DIR` | `server/db.ts` | Base folder for default DB and uploads. |
| `LIFELINE_DB_PATH` | `server/db.ts` | SQLite file path. |
| `LIFELINE_UPLOADS_DIR` | `server/db.ts` | Uploaded file directory. |
| `AI_PROVIDER` | `server/ai.ts` | `openai`, `openrouter`, `groq`, `ollama`, `custom`. |
| `AI_API_KEY` | `server/ai.ts` | Read only on the server; status exposes only `keyConfigured`. |
| `AI_MODEL`, `AI_BASE_URL` | `server/ai.ts` | Optional overrides; provider presets fill defaults. |

## Project structure

```
.
├── index.html
├── public/
│   ├── favicon.svg
│   └── theme-init.js           # tiny external script to set theme before paint (keeps CSP script-src 'self')
├── shared/
│   └── types.ts                # API response/domain types shared by server and client
├── server/
│   ├── index.ts                # starts HTTP server on 127.0.0.1, graceful shutdown
│   ├── app.ts                  # Express setup, security headers, route mounting, static serving, error handler
│   ├── db.ts                   # SQLite schema, row mappers, helpers, default settings/user creation
│   ├── seed.ts                 # demo workspace (Maya Chen / demo@lifeline.app) relative to today
│   ├── auth.ts                 # session cookie, requireAuth
│   ├── security.ts             # scrypt hashing, tokens, cookie parsing, rate limit, LIKE escaping
│   ├── errors.ts               # ApiError + zod parse helper
│   ├── validation.ts           # zod schemas for every write
│   ├── dates.ts                # local-date helpers (YYYY-MM-DD)
│   ├── ai.ts                   # provider presets, status, OpenAI-compatible chat call, JSON extraction
│   ├── planner.ts              # rule-based Rhythm Planner
│   ├── lifeboat.ts             # overwhelm triage scoring, protection and deferral dates
│   ├── briefing.ts             # local + optional AI daily briefing
│   ├── extract.ts              # text extraction (txt/md/csv/json/pdf/docx) + local document analysis
│   ├── notifications.ts        # notification generation with dedupe
│   └── routes/
│       ├── auth.ts             # register, login, demo, logout, me, profile
│       ├── tasks.ts            # tasks CRUD + recurring completion; notes CRUD under /api/notes
│       ├── life.ts             # finance, transactions, budgets, habits
│       ├── documents.ts        # upload, list/detail, delete, AI analyze, action→task
│       ├── assistant.ts        # ai status/test, messages, apply actions, clear, briefing, note summarize
│       ├── decisions.ts        # decisions CRUD, decide, review, export note/task, analyzeDecision
│       └── overview.ts         # dashboard, settings, planner, lifeboat, notifications, search
├── src/
│   ├── main.tsx                # React entry + fonts + CSS
│   ├── App.tsx                 # router, providers, protected layout
│   ├── index.css               # Tailwind v4 theme, CSS variables, component classes, animations
│   ├── context/                # AuthContext, ThemeContext, ToastContext
│   ├── lib/                    # api client, dates, formatting/meta constants, navigation, decision analysis
│   ├── components/
│   │   ├── layout/             # AppShell, Sidebar, Topbar, CommandPalette
│   │   ├── ui/                 # Modal, ConfirmDialog, PageHeader, EmptyState, SegmentedControl, ProgressRing, Markdown, Brand
│   │   ├── charts/Charts.tsx   # MiniBars, GroupedBars, Donut
│   │   └── tasks/TaskFormModal.tsx
│   └── pages/                  # Login, Dashboard, Tasks, Planner, Lifeboat, Notes, Finance, Habits, Documents, Assistant, Decisions, Notifications, Settings, NotFound
├── tests/api.test.ts           # end-to-end API tests using node:test
├── data/uploads/.gitkeep       # default upload dir placeholder (DB and uploads are gitignored)
└── .env.example
```

## Architecture notes

### Shared types, snake_case DB

`shared/types.ts` is the single source of domain shapes. SQLite columns use snake_case; `server/db.ts` maps rows to camelCase API objects (`mapTask`, `mapNote`, `mapDecision`, etc.). Frontend imports only from `shared/types` with `import type`.

### Dates

User-facing "today" comes from the client in many endpoints (`?today=YYYY-MM-DD`, or request body) so the plan and streaks match the user's local date. `server/seed.ts` and fallback defaults use the server's local date. Date strings are local calendar dates in `YYYY-MM-DD`, not UTC timestamps; timestamps (`createdAt`, `completedAt`, `createdAt` on notifications) are ISO strings.

### Auth and ownership

All `/api` routes after `app.use('/api', requireAuth)` require the `lifeline_session` cookie. Routes fetch records with `WHERE id = ? AND user_id = ?`; a record belonging to another user returns 404. Demo login creates a session for the single shared `demo-user-0001` account seeded once per database.

### Error shape

`ApiError(status, code, message, details?)` is turned into `{ "error": { "code", "message", "details?" } }` by the final error middleware. Zod failures become `400 VALIDATION_ERROR` with a readable first message and `details` (fields). Unknown errors log server-side and return a generic 500.

### AI honesty rules

- `getAiStatus()` decides whether AI is configured from env only: base URL valid http(s), model set, key present when the provider requires one.
- Never expose `AI_API_KEY`; `/api/ai/status` exposes booleans and non-secret names only.
- In demo mode: Assistant returns scripted text with `demo: true` and no actions; `POST /api/notes/:id/summarize`, `POST /api/documents/:id/analyze` and `POST /api/ai/test` return 503 `AI_NOT_CONFIGURED`.
- With AI configured, briefings and document uploads still start from local logic; briefings catch provider errors, store a local fallback and return a `notice`. Assistant parsing validates JSON, and actions are sanitized and limited before they are stored as proposals.
- Assistant actions are persisted only on `POST /api/assistant/messages/:id/apply`. Applying twice returns 409.

### Rhythm Planner

`server/planner.ts` is deterministic. Key rules: work window from settings; 30-minute lunch removed if it overlaps the window; focus capacity = min(daily focus target, window minutes); pinned tasks with `plannedDate` + `plannedStart` are placed first and create conflicts if outside work hours or overlapping; auto-scheduled tasks come from unfinished tasks due on/before the date, planned for the date, or high/urgent due within 3 days. Deep tasks are placed first into highest-energy periods; tasks longer than 60 minutes split into balanced blocks; a 10-minute buffer is added after each scheduled block. Unscheduled reasons are `capacity` or `fragmented`.

### Lifeboat

`server/lifeboat.ts` scores candidates: overdue (+30 base + 4/day, max +20), due today (+25), planned today (+10), priority (urgent 25, high 15, medium 5), in-progress (+10). Rescue budget = clamp(daily focus, min 30, max 240). Up to 3 items that fit the budget are protected (top item always, even if over budget); the rest are assigned to the least-loaded of the next 5 working days up to estimated planning capacity. `POST /api/lifeboat/apply` moves protected tasks to today (`plannedDate=today`, `dueDate=today`) and deferred tasks to their new due date, clearing planning fields.

### Decision Studio

`server/routes/decisions.ts` and `src/lib/decisions.ts` implement the same weighted scoring: weighted score = Σ(rating × weight) / Σ(weight), ratings 0–10. Sensitivity removes one criterion at a time and reports any that would change the leader. `gap < 0.5` is flagged as a close call. Exports: a Markdown note in category `Decisions` with tags `decision`, `decision-journal`; an action task in category `Decisions` with `source: 'decision'`.

### Document uploads and task conversion

`POST /api/documents` uses multer memory storage (10 MB, one file). Extension allow-list: `txt`, `md`, `markdown`, `csv`, `json`, `pdf`, `docx`. Text is extracted (unpdf for PDF, mammoth for DOCX), normalized, capped at 200,000 characters with a note. Empty/binary/corrupt files produce 422 `EXTRACTION_FAILED`. Local analysis extracts a summary, key points and action items with transparent heuristics. Uploaded files are written under a generated `<uuid>.<ext>` name in the uploads directory; DB failures remove the file.

`POST /api/documents/:id/actions/:index/task` creates a task whose `source` is `document:<docId>:<index>`, so repeated clicks return the existing task (`alreadyCreated: true`) instead of duplicating it. Deleting the document removes the stored file and record; created tasks remain.

### Frontend patterns

- `src/lib/api.ts` wraps `fetch`, parses JSON errors into `ApiClientError`, emits `lifeline:unauthorized` on 401 (AuthContext clears the user), and supports abort signals and FormData upload.
- `src/lib/format.ts` centralises display metadata (priority, status, energy, recurrence, category lists, habit colours) and `cn`.
- `src/index.css` defines the design system: CSS variables under `:root` / `[data-theme="dark"]` and `[data-theme="light"]`, Tailwind v4 `@theme inline` mappings (so classes like `bg-surface2`, `text-accent`, `border-accent-border` work), and component classes (`card`, `btn`, `input`, `badge`, `icon-tile`, `chip`, `markdown`, `skeleton`, `range`, etc.). Prefer these over long utility chains for consistent styling.
- Pages handle their own loading skeleton, error state with retry, and empty state. Mutations show a toast and re-fetch or update local state. Server-wide notifications refresh via the `lifeline:notifications-changed` window event.
- Modals use `src/components/ui/Modal.tsx` (Escape to close, backdrop click, body scroll lock, autofocus). Destructive actions use `ConfirmDialog`.
- Deep links: `/tasks?task=id` (and `?new=1`, `?status=done`), `/notes?note=id`, `/finance?month=YYYY-MM&tx=id`, `/documents?doc=id`, `/tasks?task=id` from search/notifications; `/settings#planning` and `/settings#ai` scroll to the matching section after load.
- Theme is stored in `localStorage` under `lifeline-theme`; `public/theme-init.js` applies it before paint.

## API map

All routes below are under `/api` and require auth unless marked public.

| Area | Endpoints |
| --- | --- |
| Health (public) | `GET /health` |
| Auth | `POST /auth/register`, `POST /auth/login`, `POST /auth/demo`, `POST /auth/logout` (all public); `GET /auth/me`, `PUT /auth/profile` |
| Tasks | `GET /tasks`, `GET /tasks/:id`, `POST /tasks`, `PUT /tasks/:id`, `DELETE /tasks/:id` |
| Notes | `GET /notes`, `POST /notes`, `PUT /notes/:id`, `DELETE /notes/:id`, `POST /notes/:id/summarize` (AI only) |
| Finance | `GET /finance?month=YYYY-MM`, `GET /transactions?month=`, `POST /transactions`, `PUT /transactions/:id`, `DELETE /transactions/:id`, `POST /budgets` (upsert), `DELETE /budgets/:id` |
| Habits | `GET /habits?today=`, `POST /habits`, `PUT /habits/:id`, `DELETE /habits/:id`, `POST /habits/:id/toggle` |
| Documents | `GET /documents`, `POST /documents` (multipart `file`), `GET /documents/:id`, `DELETE /documents/:id`, `POST /documents/:id/analyze` (AI only), `POST /documents/:id/actions/:index/task` |
| Decisions | `GET /decisions`, `POST /decisions`, `GET /decisions/:id`, `PUT /decisions/:id`, `DELETE /decisions/:id`, `POST /decisions/:id/decide`, `POST /decisions/:id/review`, `POST /decisions/:id/export/note`, `POST /decisions/:id/export/task` |
| Assistant / AI | `GET /ai/status`, `POST /ai/test`, `GET /assistant/messages`, `POST /assistant/messages`, `POST /assistant/messages/:id/apply`, `DELETE /assistant/messages`, `POST /briefing` |
| Overview | `GET /dashboard?today=`, `GET /settings`, `PUT /settings`, `GET /planner?date=&weekStart=`, `POST /lifeboat/preview`, `POST /lifeboat/apply`, `GET /notifications?today=`, `PATCH /notifications/:id/read`, `POST /notifications/read-all`, `GET /search?q=` |

## Database and resetting data

The schema is created on startup with `CREATE TABLE IF NOT EXISTS` in `server/db.ts`. There is no migration system; early-stage schema changes require deleting the local development database.

To reset local data (destructive — removes all local accounts, demo edits, uploads and settings):

1. Stop the server.
2. Delete `data/lifeline.db` and its `-wal` / `-shm` files, and files in `data/uploads/` except `.gitkeep`.
3. Start the server again; the schema and demo workspace are recreated automatically.

Never ship a database or upload folder in Git; both are ignored.

## Testing

`tests/api.test.ts` starts the real Express app with a temporary data directory, a temporary SQLite file and a temporary uploads directory, then drives it through `fetch` with session cookies.

- Environment is set before `server/app.ts` is imported (dynamic `import()` inside `before`).
- `AI_PROVIDER`, `AI_API_KEY`, `AI_MODEL` and `AI_BASE_URL` are set to empty strings so a local `.env` cannot switch tests into live AI mode.
- The final test starts a local mock server that answers `POST /v1/chat/completions`, points `AI_BASE_URL` at it and sets a test key, then clears those variables in `finally`. No external AI service is contacted.
- Coverage: health/auth/session protection, demo seed, tasks CRUD + recurrence + ownership, notes + no-AI summarize error, settings + planner (assumptions, unscheduled work, pinned conflicts), finance (warnings, over-budget alerts, report disclaimer, transaction edit/delete), habits (streaks, future-date rejection), lifeboat (preview, validation, apply, untouched tasks), decisions (weighted scoring, decide, reflection, exports, delete), documents (type/size/empty errors, extraction, local analysis, idempotent action→task, file cleanup), global search (all modules, empty query, `%` escaping), assistant demo mode & privacy, briefing, notifications dedupe/read state/isolation, and AI mode with the mock provider (status without key, connection test, Assistant JSON reply and sanitized proposals, Apply and double-apply guard, note summary with structured content, document analysis with fenced JSON and JSON-mode retry, AI briefing, 401/429 error mapping, key redaction, briefing local fallback).
- The tests never touch `data/lifeline.db` and clean up the temp directory afterwards.

Add tests to the same file or extend `npm test` to include a new file. Use a local mock server for AI tests; do not call external AI services in the default test run.

## Manual QA flows

Useful checks when changing UI or core flows:

1. Sign in / register / demo; refresh and confirm the session persists; sign out and confirm protected pages redirect to `/login`.
2. Dashboard: briefing appears automatically in demo mode and is labelled local; refresh briefing; complete a task and see stats/alerts update.
3. Tasks: create a recurring task, complete it, confirm the next occurrence; switch list/board/calendar views.
4. Planner: change Settings → Planning rhythm, then check assumptions and conflicts update; pin a block and lock in the plan.
5. Lifeboat: preview, uncheck/check items, apply, and verify due dates and planned dates on the Tasks page.
6. Documents: upload a `.md` or `.txt` file, check summary/key points/action items, add an action to tasks twice (no duplicate), delete the document.
7. Decisions: start a decision, change weights/scores, watch the live leader/close-call/sensitivity update, record a decision, save reflection, export note/task.
8. Assistant in demo mode: scripted reply labelled Demo mode, no action cards; clear chat. With AI configured: proposals appear as cards and are saved only after Apply.
9. Search: press `⌘K` / `Ctrl+K`, search across modules, open a result; Escape closes.
10. Settings: confirm currency defaults to INR (rupees) and amounts show the ₹ symbol with Indian digit grouping; save work window/energy/focus/currency and confirm Finance/dashboard currency changes; copy an AI snippet; run Test connection with and without a configured key.

## Conventions and tips

- Keep server write paths validated by a zod schema in `server/validation.ts` and throw `ApiError` with an explicit status/code/message.
- Scope every database query to `req.user!.id`. New tables need an index on `(user_id, ...)`.
- Update `shared/types.ts` when an API shape changes and keep `server` and `src` typechecks green.
- Never return password hashes, raw session tokens or `AI_API_KEY` to the client. Document uploads have no public URL.
- Demo and non-AI outputs must remain clearly labelled; do not add AI-sounding copy to rule-based features.
- Server-side SPA fallback uses `res.sendFile('index.html', { root: distDir })`. Keep it root-relative: absolute paths can fail when the project lives under a dot-prefixed directory (for example `~/.config/...`) because the `send` library treats dot segments as dotfiles.
- Server binds only to `127.0.0.1`. Use a reverse proxy for any remote access, set `COOKIE_SECURE=true` behind HTTPS, and note there is no password reset or email flow in this build.
- When changing the Vite build, re-run `npm run build` before `npm start`; `npm start` serves `dist/` as-is.
