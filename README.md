# System Design Study Desk

HLD + LLD interview prep that runs free in **your own Google account**.

## 🚀 [Set up System Design Study Desk → jeetsavsani1173.github.io/system-design-study-desk](https://jeetsavsani1173.github.io/system-design-study-desk/)

A step-by-step setup page: personalise your settings, copy the two files, deploy, import the topics. About 10 minutes.

---

## What it does

- **Curated topics:** 222 to start with (113 HLD + 109 LLD).
  - **High-Level Design:** core concepts, networking, APIs, databases, caching, async messaging, distributed systems, architecture patterns, trade-offs, and interview problems (Easy / Medium / Hard).
  - **Low-Level Design:** OOP fundamentals, class relationships, design principles (DRY, YAGNI, KISS, SOLID), UML, GoF design patterns (most with a second Scaler resource), concurrency and multi-threading, and LLD interview problems.
- **Planner:** a daily goal and a target date; auto-plan the whole list; a week view.
- **Spaced revision:** finished topics come back after 3 → 7 → 21 → 45 → 90 → 180 days.
- **AI study notes:** core idea, when to use, trade-offs, numbers, real-world examples and follow-up questions, plus flashcards.
  - Works with your own OpenAI key, or with copy & paste into any free AI chat.
- **Flashcard drills, streaks and an activity heatmap.**
- **Make it yours:** add topics, sections and links straight in the Google Sheet's **HLD** / **LLD** tabs.

Every user gets their own copy: all topics start as **Pending**, and progress stays private in their own Google Sheet.

## Files

| Path | Purpose |
|---|---|
| `index.html` | Setup page (GitHub Pages home) |
| `sd-topics.csv` | Starter topic list used by the one-click import |
| `src/Code.gs`, `src/Index.html` | The app — paste these into Apps Script |
| `tools/` | Rebuild the topic list from the workbook and validate every link |
| `tests/` | Offline tests, browser tests and a local preview server (not deployed) |

## Updating your copy

1. Paste **both** new files from `src/` into the Apps Script editor.
2. **Deploy → Manage deployments → ✏️ Edit → New version → Deploy.**
3. New topics: in the app, **⚙️ Settings → 📚 Topics → 🔄 Update the list**. Your progress is kept.

## Development

```bash
node tests/run.js                                      # unit tests: topic list, server API, page checks
TODAY=2026-12-09 MOCK_AI=1 node tests/server.js        # preview at http://localhost:8767 (empty sheet → import)
npm i --no-save playwright-core && bash tests/browser/run.sh   # browser tests in real Chrome
```

**Updating the topic list** (after editing the workbook):

```bash
python3 tools/build-topics.py "Java + LLD + HLD Learning Plan.xlsx" sd-topics.csv   # needs: pip install openpyxl
python3 tools/check-links.py sd-topics.csv /tmp/links.json                          # every link must be OK
node tests/run.js                                                                   # update the counts in tests/test-csv.js and index.html
```

Topic links point to public articles and videos by their authors (AlgoMaster, Scaler, GitHub and others). Built by Jeet Savsani ❤️
