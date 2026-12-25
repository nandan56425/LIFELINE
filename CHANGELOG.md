# Changelog

All notable changes to LIFELINE are recorded here. Dates use the project's local working date (YYYY-MM-DD).

## [Unreleased] — 2026-12-25

### Changed

- Default currency is now the Indian rupee (INR). Finance, budgets, dashboard totals, notifications, briefings, search snippets and chart tooltips format INR with the Indian locale and digit grouping (for example `₹1,23,456.78`). Other currencies remain selectable in Settings.
- Existing workspaces that still had the old USD default switch to INR once on startup (`PRAGMA user_version` migrations 1 and 2), and the demo ledger is rescaled to realistic rupee amounts. No transactions or budgets are added or removed. Cached briefings and notifications that contained dollar text are removed and regenerated in the workspace currency.
- Whole amounts show no decimals (`₹14,500`); amounts with paise always show two (`₹20,755.10`).
- Added unit checks for rupee formatting and an API check that Finance warnings and the monthly report use the rupee symbol and Indian digit grouping.

## [1.0.0] — 2026-12-24

First complete local-first build.

### Added

- **Foundation:** React 19 + TypeScript + Vite 8 + Tailwind CSS 4 frontend; Express 5 + TypeScript + `node:sqlite` backend; shared API types; zod validation; Helmet security headers; Vite dev proxy; production static serving with CSP and SPA fallback.
- **Auth:** email/password registration and login, scrypt password hashing, hashed session tokens in an `HttpOnly` `SameSite=Lax` cookie, logout, demo workspace one-click access, rate limiting, protected API routes with per-user data ownership.
- **Dashboard:** greeting, daily briefing (local or AI, auto-generated on first load, refresh button), stat strip, today's tasks with completion toggle, weekly completions, upcoming deadlines, daily progress ring, habits summary, spending summary, priority alerts and pending activities.
- **Tasks:** full CRUD, priorities, due date/time, category, estimate, energy type, recurrence (daily/weekly/monthly) with next-occurrence creation on completion, planned date/time, detail view, list / Kanban board / month calendar views, filters and search.
- **Rhythm Planner (original):** transparent rule-based, energy-aware day and week planning with assumptions, unscheduled work reasons, pinned-block conflicts, pin/unpin and lock-in.
- **Lifeboat (original):** urgency-scored overwhelm triage with protected priorities, rescue budget, load-balanced deferral dates across working days, and checkbox review before applying changes.
- **Decision Studio (original):** weighted decision matrix with live scores, close-call warning, one-at-a-time sensitivity analysis, decision journal with recorded choice, review date and reflection, plus Markdown note and action task exports.
- **Notes:** Markdown editor and live preview, tags, pinning, categories, task links, optional AI summary (clear error when no model is configured).
- **Finance:** manual income/expense transactions, monthly budgets with upsert, category donut and six-month grouped bars, spending warnings, over-budget alerts in Finance and Dashboard, monthly narrative report with explicit "not financial advice" notice.
- **Habits:** create/edit/delete habits with icon, colour and weekly target; per-day check-in toggles; current and longest streaks; weekly targets and progress; last-seven-days chart; milestones from real check-in history.
- **Documents:** drag-and-drop or click upload for PDF, DOCX, TXT, Markdown, CSV and JSON (10 MB max); safe type/size validation and storage; text extraction; local summary, key points and action items; AI analysis when configured; extracted text download; idempotent action-item → task conversion; delete with file cleanup.
- **Assistant:** chat interface; real AI mode through any OpenAI-compatible provider configured by server environment variables; proposed tasks/notes require explicit Apply; honest scripted demo mode with no fake actions when unconfigured; clear conversation.
- **Global search:** `⌘K` / `Ctrl+K` command palette across tasks, notes, documents, transactions, habits and decisions, plus quick navigation and creation actions.
- **Notification centre:** in-app alerts for overdue tasks, deadlines due today/tomorrow, open habits, budgets at 80%+ or over limit, and system messages; day-level dedupe; mark one/all as read; popover in the topbar.
- **Settings:** planning rhythm (work window, energy profile, daily focus target, display currency), AI setup with provider snippets, status and connection test, account card, dark/light appearance, privacy notes.
- **Design system:** dark-first premium UI with optional light theme, reusable CSS component classes and chart components, professional Lucide icons, skeleton loaders, error states, empty states, responsive layouts and reduced-motion support.
- **Documentation and tests:** `README.md`, `DEVELOPMENT.md`, `PROJECT_STATE.md`, `.env.example`, this changelog, and 14 end-to-end API tests using Node's test runner against a temporary database. The final test exercises AI mode against a local mock OpenAI-compatible server: connection test, Assistant proposals and Apply, note summary, document analysis with JSON-mode retry, AI briefing, provider errors, key redaction and local briefing fallback.

### Fixed during the build

- Assistant message history query used `rowid` on an outer query that did not select it, causing a 500 error. The inner query now selects `rowid AS seq` and the outer query orders by it.
- Production SPA fallback failed with 500 when the project directory lived under a dot-prefixed path (for example `~/.config/...`), because `res.sendFile` treated `.config` as a dotfile. The fallback now uses a root-relative `sendFile('index.html', { root: distDir })`.
- Dashboard briefing returned `null` on the very first load until the client auto-requested it; covered by tests for the auto-generate flow.

### Known limitations

- Real hosted AI provider calls were not verified in the build environment (no credentials were available). AI mode is covered against a local mock OpenAI-compatible provider; demo/local mode and AI error paths are also verified.
- No password reset, email verification or email/push notifications.
- Demo workspace is shared by all visitors.
- Scanned/image-only PDFs are not supported (no OCR).
- Finance is single-currency display only with no conversion and no bank connections.
- Rate limits are in-process memory only; SQLite is single-process local-first storage.
- No data export/import or schema migration system yet.
