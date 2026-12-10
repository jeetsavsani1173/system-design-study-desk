# Testing — System Design Study Desk 2026.12.10-1

**140 checks pass:** 61 unit tests (`node tests/run.js`) and 79 browser checks in real Chrome (`bash tests/browser/run.sh`).
All 249 links in the topic list were validated live (`tools/check-links.py`).
Every browser suite starts on its own fresh preview server, i.e. as a brand-new user with an empty Google Sheet.

## Content — `sd-topics.csv` from the updated workbook (2026-12-09, second update)

Rebuilt with `tools/build-topics.py` from *Java + LLD + HLD Learning Plan.xlsx*:

- **222 topics:** HLD 113 and LLD 109 (was 71).
- **Second update (Database Fundamentals):** Database Partitioning was added, “Data Replication” became “Database Replication” with a public link, Database Architectures (the dead MongoDB link) was removed, and Databases Types now points to AlgoMaster `/learn/system-design/database-types`. The section was also reordered and re-prioritised. In the UI, the section shows the 9 topics in the workbook order with the new priorities, and marking one done writes **Done** to the sheet.
- **LLD's new sections:** 🧱 OOP Fundamentals (7), 🔗 Class Relationships (4), 🧭 Design Principles (5), ⏱️ Concurrency and Multi-threading Concepts (19, in 4 groups) and ⏱️ Concurrency and Multi-threading Problems (9).
- **Other LLD changes:** Memento has been added, and the UML and design-pattern topics now point to AlgoMaster's `/learn/lld/…` pages.

### Link validation (`python3 tools/check-links.py sd-topics.csv out.json`)

Every topic link, second (Scaler) link and header resource was checked: **249 unique links, 249 OK**.

| Source | Links | How it was checked | Result |
|---|---|---|---|
| GitHub (awesome-low-level-design) | 35 | Page loads, the file name matches the topic, and the **raw markdown the app fetches for AI notes** loads (260–550 words each) | ✅ 35/35 |
| Scaler | 28 | Page loads, and its title is the topic (e.g. “Observer Design Pattern – Scaler Topics”) | ✅ 28/28. Memento's `<title>` tag is generic, but its heading and og:title are “Memento Design Pattern” |
| AlgoMaster (`algomaster.io`, `blog.algomaster.io`) | 132 | HTTP status, soft-404 and home-page-redirect detection, and the title matches the topic. For the five newsletter posts with generic titles, the body text was checked: 1,200–2,400 words, on-topic | ✅ 132/132 |
| YouTube | 36 | YouTube oEmbed (the video exists and is public), and the video title matches | ✅ 36/36 |
| Others (Medium, MongoDB, Confluent, AWS, Google Cloud, Kleppmann, …) | 18 | HTTP status and title | ✅ after one fix |

### Content problems found in the workbook and fixed in the list

1. **Database Architectures:** the MongoDB article returned **404**. ✅ The topic has been removed in the workbook.
2. **Design Principles** (DRY, YAGNI, KISS, SOLID ×2): these five rows have links but **no Status**, so they were read as headings. A linked row now always counts as a topic.
3. **Data Replication:** linked to a **private Google Sheet**. ✅ Fixed in the workbook (now “Database Replication” → AlgoMaster).
4. **Design Autocomplete for Search Engines** (still in the workbook): links to *Design Instagram*. It's replaced with the autocomplete article.

These fixes live in `tools/build-topics.py` (`FIX_LINKS`), so they are re-applied every time the list is rebuilt.

## Unit tests (`node tests/run.js`)

| Suite | Tests | Covers |
|---|---|---|
| Topic list (`test-csv.js`) | 13 | Import format and header; 222 topics (113 HLD / 109 LLD); every topic has a link; second resources only on LLD; **no private data** (no Google Sheets links, emails or sheet IDs); no statuses published; priorities; section/group rules the parser relies on; unique titles and links; the three fixed links |
| Server API (`test-server.js`) | 34 | See below |
| Page and repository (`test-lint.js`) | 14 | No `//` in client strings; both scripts compile; no `<form>`/password inputs; only two files in `src`; **matching versions**; old “HLD/LLD Blogs” names gone; every button action has a handler; import and load use timeouts; no personal data in published files; `.gitignore`; setup page ↔ app consistency (topic count, Script Property names, SETTINGS JSON, text-free favicon) |

The server tests cover:

- **First run:** an empty sheet asks for the import. The import creates the **HLD** and **LLD** tabs with every topic pending, plus resources, sections, groups, priorities, second resources and interview notes, and readable formatting with Status dropdowns. Keys are unique and stable across installs.
- **Import safety:**
  - owner only;
  - refuses non-https addresses, HTTP errors, network errors, wrong files and empty lists, and changes nothing on failure;
  - tolerates a BOM, Windows line endings and unknown rows;
  - re-importing without “update” changes nothing.
- **Update the list:** keeps statuses, priorities, notes, revisions and flashcards. Added topics start pending, removed topics disappear.
- **Topics:**
  - status changes are written to the sheet and drive the revision schedule;
  - priority is written in each tab's format;
  - notes, dates and study notes are validated (impossible dates like 2027-02-30 are rejected);
  - unknown topics give clear errors.
- **Revision and planning:**
  - again / good / easy scheduling;
  - the planner saves, moves and clears dates;
  - flashcard editing keeps stats, drills move boxes, and the 60-card limit is enforced.
- **Your own rows:** sections, groups and topics typed into the tab appear and can be updated.
- **Access:**
  - owner, editor, viewer and stranger;
  - AI settings are owner-only, and the key never reaches the page.
- **Settings:** the in-app values and a hand-typed `SETTINGS` property are validated the same way.
- **Distribution:**
  - no sheet connected → a clear “connect your Google Sheet” page, not “Access restricted”;
  - a bound script needs no ID; `SPREADSHEET_ID` accepts an ID or a URL; a bad ID gives a clear error;
  - `APP_NAME` is used;
  - no personal sheet ID ships in the code;
  - only links that are in the sheet can be fetched.
- **Videos:**
  - a YouTube topic fetches the video **outline** (title, channel, length, description and chapters, with links and hashtags removed);
  - if the watch page can't be read, oEmbed is used instead; private or removed videos and an unreachable YouTube give clear messages;
  - video IDs are read from every link format (watch, youtu.be, shorts, embed, playlists).
- **AI prompt per source:** an outline is described as "not a transcript", so the AI follows the chapters using its own knowledge; transcripts get a speech-text note; topic-only uses general knowledge; unknown source kinds are ignored.
- **Note source:** saved notes remember where they came from. Manual edits keep it, a new AI import replaces it, and bad values are dropped.

## Browser tests (`tests/browser/`, real Chrome)

| Suite | Checks | Covers |
|---|---|---|
| `flow.js` — new user | 19 | Viewer on an empty desk sees “ask the owner”; welcome on every page; empty and invalid import addresses refused; one-click import (all topics); tabs named HLD / LLD; HLD page; mark done → sheet + badge; topic drawer; LLD second resources; ⌘K search; Settings → 📚 Topics; **Update the list** asks first and keeps progress; Planner / Revise / Activity; version-mismatch banner; server failure → clear error with Try again; view-only; dark + phone; no JS errors |
| `study.js` — studying | 15 | AI notes (fetch article → generate → save, demo AI); **YouTube topic → video outline**, transcript help, ✕ at the top closes and keeps the draft, source shown in the notes reader; **pasted transcript → timestamps removed**, transcript prompt; **Use topic only**; **✕ at the top of every window** (edit notes, edit flashcards); copy-paste AI prompt and paste-back; manual notes; flashcard editor; flashcard drill; revision session after 3 days; auto-plan; filters and search; priority; editor account; no JS errors |
| `mobile.js` — 390 px phone | 9 | The page is exactly the screen width and the bottom nav is on screen; every page without horizontal scroll; full-width drawer; no JS errors |
| `content.js` — content in the UI | 14 | **Every topic of the list is shown once with its exact link** (HLD 113, LLD 109); sections appear in the list's order; the new LLD sections and topics; **all 22 Scaler second resources** on the row and in the drawer with exact links; header resources; links open in a new tab; layout at **360, 390 and 430 px phones and 768 / 1024 px tablets** (exact screen width, no horizontal scroll, navigation reachable, no cards cut off or titles clipped); no JS errors |
| `setup.js` — setup page (redesigned) | 22 | Title, favicon, hero, topic count; first visit (guided: only step 1 open, 0%, step 1 current); both files load with matching versions; **email validation** (invalid → inline error and the Value button is disabled; valid → lowercased); SETTINGS JSON, pace, https-only `TOPICS_CSV_URL`; **target date in the past warns**; **sheet link without an ID → error**, full URL → `SPREADSHEET_ID`; sharing advice and clean email lists; copy buttons (full Code.gs, exact values, “✓ Copied”); **Continue → next step** (collapse, open next, rail, 14%); reopen by click and Enter (aria-expanded); progress survives reload; finishing all steps → “You’re all set” at 100%; **Start over** confirms, resets and reopens step 1 (answers kept); rail links open steps; **file-load failure → clear warning**; dark theme persists; 360 / 390 / 430 / 768 px layouts with every step expanded; no JS errors |

## Bugs found and fixed

1. **Private link in the content:** “Data Replication” pointed to a personal Google Sheet. It now points to AlgoMaster's database-replication page.
2. **Wrong link:** “Design Autocomplete for Search Engines” opened *Design Instagram*. It now points to the autocomplete article.
3. **Personal sheet ID hard-coded** in `Code.gs`. Removed: the app uses the bound sheet or `SPREADSHEET_ID`, which can be an ID or a URL.
4. **No sheet connected** showed a generic load failure. It now shows a clear “connect your Google Sheet” page.
5. **The `SETTINGS` property wasn't validated**, so a typo could break the planner. It now goes through the same validation as in-app saves.
6. **Impossible dates** (e.g. 2027-02-30) were accepted as planned and target dates. They're now rejected.
7. **Phone layout:** the top bar was wider than a 390 px screen. The browser zoomed out, the bottom navigation ended up below the screen and the account chip was cut off. The top bar now fits 360–390 px.
8. **Phone layout in the preview:** the page had no viewport tag of its own. It's added (harmless inside Apps Script).
9. **Dates could drift from the server:** the page computed “today” from the browser clock and the server from the script time zone. The page now follows the server's date. The setup page also tells users to set the script time zone.
10. **Loading could hang forever:** the first load now times out after 60 s with a clear error and Try again. The import times out after 120 s.
11. **Sidebar labels wrapped** (“High-Level Design” next to the % badge). They're now **HLD** / **LLD**, with the full names on the page headings and in tooltips.
12. **Track pages on phones:** a large lone progress ring took the first screen, and the priority filter ran off the edge. Now a small ring sits beside the title and the filters wrap (checked at 360 / 390 / 430 px).
13. **Setup page always showed “The files couldn’t be loaded”:** the warning’s `display: flex` overrode its `hidden` attribute. Hidden elements now always stay hidden (found by the new setup-page test).

14. **Header logo:** the 🏗️ emoji on a pale accent tile looked blurry, and the title wrapped unevenly. It's now the teal diagram logo (same as the setup page and favicon), with the full title on two balanced lines.
15. **YouTube topics gave the AI nothing to read** (36 of 222 topics). YouTube doesn't let apps read transcripts, so the app now fetches the video's outline and the AI writes from it plus its own knowledge. Pasted transcripts are cleaned automatically, there's a **Use topic only** button, and an article second resource is picked first when the main link is a video. Saved notes show their source.
16. **AI study notes could only be closed from the bottom.** Every window now has a ✕ at the top right (and Esc). Closing the AI window keeps the draft.

## Not covered here

- A real Apps Script deployment and real Google Sheets (needs your Google account).
- Live OpenAI answers. The AI path was tested with canned replies, so the request, parsing and saving are covered, but not answer quality.
- Article fetching from Google's servers: some sites block automated access. The app then asks you to paste the text, and that path is tested.
