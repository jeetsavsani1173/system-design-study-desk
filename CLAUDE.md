# CLAUDE.md — System Design Study Desk

Context for AI-assisted development. Read this before changing anything.

## What this is

A free, self-hosted HLD + LLD interview-prep app that runs on **Google Apps Script** in each user's own Google account.
Every user creates their own Google Sheet, pastes the two app files into Apps Script, deploys a web app, and imports the
starter topic list with one click. Each user's data is isolated in their own sheet. There is no shared backend.

- **App:** `src/Code.gs` (server) and `src/Index.html` (the whole client: HTML, CSS and JS in one file). These are the
  **only** two files users copy, and a test enforces that `src/` contains nothing else.
- **Setup guide:** `index.html` at the repo root, served by GitHub Pages. It's a guided 7-step page that copies the files,
  builds the Script Properties and links the topic CSV.
- **Starter content:** `sd-topics.csv` (HLD + LLD topics), served from GitHub Pages and imported by the app.

## Repository layout

| Path | Purpose |
|---|---|
| `src/Code.gs` | Server: sheet parsing, import, state, revision scheduling, article fetching, OpenAI calls, access control |
| `src/Index.html` | Client SPA (vanilla JS, no build step, no external scripts) |
| `index.html` | Setup page (GitHub Pages) |
| `sd-topics.csv` | Topic list: `Track,Type,Title,Link,Alt Title,Alt Link,Priority,Note` |
| `tools/build-topics.py` | Rebuilds `sd-topics.csv` from the curator's `.xlsx` (applies `FIX_LINKS`, `RESOURCE_LABELS`) |
| `tools/check-links.py` | Validates every link (status, soft-404, redirects, GitHub raw, YouTube oEmbed); exits 1 on failure |
| `tests/` | Unit tests (Node + mock Apps Script harness) and browser tests (playwright-core) |
| `TESTING.md` | What is tested, check counts, and a numbered list of bugs found and fixed. Keep it current. |

## Architecture notes

- **Sheet tabs `HLD` and `LLD`** (names in `TRACKS` in `Code.gs`). `parseTrack_` reads them like this:
  - rows above the `Topic Name…` header row are resources (label, url);
  - a row starting with an emoji starts a section;
  - a plain text row is a group;
  - a row with a Status, or with a link, is a topic.
  - Topic keys are `track:slug(title)`, for example `hld:caching-101`.
- **Per-user state:**
  - Notes, planned dates, revision data, study notes and flashcards live in the hidden `_TrackerState` sheet. Changes are logged in `_TrackerLog`.
  - Status and priority are written back to the visible HLD/LLD tabs.
- **Import:**
  - `importTopics(url, mode)` is owner only.
  - `mode = 'replace'` ("Update the list") keeps statuses and priorities, matched by title slug.
  - State in `_TrackerState` is never touched by an import.
- **Config:** everything comes from Script Properties. Nothing personal is in the code.
  - Required or set up by the setup page: `OWNER_EMAIL`, `SETTINGS` (JSON, validated by `cleanSettings_`), `TOPICS_CSV_URL`.
  - Optional: `APP_NAME`, `SPREADSHEET_ID` (an ID or a URL, for a standalone script), `ALLOWED_EMAILS`, `EDITOR_EMAILS`, `OPENAI_API_KEY`, `OPENAI_MODEL`, `AI_DAILY_LIMIT`.
  - The OpenAI key is set inside the app (Settings → AI assistant) and never reaches the client.
- **AI notes:**
  - `fetchArticle(key, which)` fetches only URLs that are in the sheet. Nothing fetched is stored.
  - `generateStudyNotes(key, input)` calls the OpenAI Responses API with a strict JSON schema (`AI_SCHEMA_`).
  - The copy & paste prompt (`buildPrompt` in `Index.html`) and the server prompt (`studyPrompt_`) must stay in sync, including the per-source wording in `sourceNote_`.
- **YouTube:**
  - Apps cannot read transcripts, so `fetchVideoOutline_` returns the title, channel, length, description and chapters as `kind: 'outline'`, with an oEmbed fallback.
  - Pasted transcripts are cleaned on the client by `cleanTranscript`.
  - Source kinds are `article | transcript | outline | general | pasted`. They're stored with the notes as `study._src` and exposed as `item.studySource`.
- **Windows:** `openModal` adds a top-right ✕ (`.dr-close.modal-x`) to any window that doesn't have its own `.dr-close`. Pass `opts.guard` to confirm before discarding unsaved edits.

## Rules that will break things if ignored

1. **No literal `//` in client JavaScript strings or regexes** in `src/Index.html`, because the Apps Script HTML pipeline can strip it.
   - For URLs, write `'https:' + '/' + '/'`.
   - For host checks, use the `host()` helper instead of a URL regex.
   - `tests/test-lint.js` enforces this.
2. **Version handshake:** `APP_VERSION` in `Code.gs` must equal `CLIENT_VERSION` in `Index.html`. Bump **both** whenever either file changes (format `YYYY.MM.DD-n`). Update the title line of `TESTING.md` too. A mismatch shows users an "Update needed" banner.
3. **Keep `[hidden]{display:none!important}`.** Component `display` rules otherwise override the `hidden` attribute.
4. **No personal data in any committed file:**
   - no real sheet IDs;
   - no real emails other than generic test ones like `owner@gmail.com`;
   - no API keys.
   - Tests guard this with generic patterns. Never write a real ID or email into a test either.
   - Never read or commit `.env` files.
5. **Setup page ↔ app consistency** is linted. If you change any of these, update `index.html` (`const TOPICS = N`, `props()`, step text) in the same change:
   - Script Property names;
   - `SETTINGS` keys;
   - the topic count.
6. **Mobile:**
   - Pages must be exactly the screen width at 360–430 px, with no horizontal scroll and the bottom nav on screen.
   - The top bar must fit a 360 px screen; if it overflows, the browser zooms out.
7. **Client calls go through `call()` with timeouts.** The first load times out after 60 s and the import after 120 s. Show clear errors with a way to retry.
8. **Content changes go through `tools/build-topics.py`.**
   - Don't hand-edit `sd-topics.csv`.
   - After rebuilding, run `tools/check-links.py`.
   - Update the topic counts: `test-csv.js` expects them, and `index.html` has `const TOPICS`.

## Testing

Run these before every commit. Everything must pass, and the counts in `TESTING.md` must be updated.

```bash
node tests/run.js                 # unit: CSV, server API (mock Apps Script), lint
bash tests/browser/run.sh         # browser: flow, study, mobile, content, setup (real Chrome)
```

- **Browser tests need `playwright-core`.**
  - Install it with `npm i --no-save playwright-core`, or point `NODE_PATH` at an existing install.
  - Each suite starts a fresh preview server, which means a brand-new user with an empty sheet.
  - Set `FULL_ERR=1` to print the full Playwright error when a check fails.
- **Preview server** (`tests/server.js`): runs `Code.gs` against an in-memory sheet at http://localhost:8767.
  - Environment options: `MOCK_AI=1` (canned AI answers and article/YouTube pages), `SEED=1` (imports the list on start), `TODAY=YYYY-MM-DD`, `TEST_HOOKS=1`.
  - Add `?as=viewer@gmail.com` or `?as=editor@gmail.com` to the URL to test other roles.
- **Setup page:** serve the repo root with any static server and open `index.html`. `tests/browser/setup.js` starts its own.
- When adding a feature:
  - add server tests to `tests/test-server.js` and browser checks to the matching suite;
  - check the UI on desktop and on a 390 px phone, in light and dark mode.
- **Gotchas in browser tests:**
  - The AI window remembers the last mode (One-click AI vs Copy & paste) per browser.
  - "Save automatically" closes the AI window after generating.
  - `lib.js` auto-accepts dialogs.

## Git

- Commit and push only when the maintainer asks.
- Before committing, scan the diff for personal data.
- Use the repository's configured git identity. Don't change git config.
- After pushing app changes, remind the maintainer that users must copy **both** files and create a new deployment version.
