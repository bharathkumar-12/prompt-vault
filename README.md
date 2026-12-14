# Prompt Vault

A local-first library for the prompts you actually reuse. Save them with a model and tags, fill in `{{variables}}` and copy the result, keep a version history you can diff and restore, and see which prompts earn their place. Everything lives in your browser; there is no account, no backend and no network request.

![Library view with search, tags and model filters](docs/screenshots/library.png)

## What it does

- **Templates with variables.** Write `{{name}}` anywhere in a prompt. Open the prompt, fill the fields, watch the result update live, and copy it. Filled-in values are never saved into the prompt.
- **Version history.** Every edit keeps a snapshot (the last 20). Compare any version with the current text as a line diff, or restore it. Restoring puts the text you replaced into history, so nothing is lost.
- **Search that understands operators.** `tag:code rating:>=4 review`, `model:claude`, `is:favorite`, `is:unrated`, `"exact phrase"`. Matches are highlighted in the title and preview.
- **Structure checklist.** A quick read on whether a prompt states a role, an output format, constraints and examples, whether it separates variable input from instructions, and whether it is very long. These are wording checks (see [Limits](#limits)), not a model evaluation.
- **Tag suggestions** while you write, based on what the prompt says.
- **Ratings, favorites and notes** on every prompt, plus a usage counter that goes up when you copy.
- **Insights.** Ratings, models and tags at a glance, prompts that deserve another look (used a lot, rated low or never rated) and your most copied prompts.
- **Import and export.** One JSON file. Importing shows conflicts and lets you keep yours, replace them or keep both. The previous library is kept as a single backup you can restore from the toast.
- **Honest failure states.** Corrupt storage is kept aside and reported instead of being overwritten. Blocked or full storage switches to a clearly labelled in-memory mode.
- **Keyboard and accessibility.** `/` search, `n` new prompt, `?` shortcut help. Dialogs trap focus and return it, status is never colour alone, motion respects `prefers-reduced-motion`, and every view passes axe with no violations in the cases I tested.
- **Responsive.** The sidebar becomes a drawer below 900px; the app is usable at 390px wide without sideways scrolling.

| Search operators | Prompt detail with variables |
| --- | --- |
| ![Searching with operators](docs/screenshots/search.png) | ![Filling a template](docs/screenshots/template.png) |

| Version history and diff | Insights |
| --- | --- |
| ![Comparing a previous version](docs/screenshots/history.png) | ![Insights page](docs/screenshots/insights.png) |

<img src="docs/screenshots/mobile.png" alt="Library on a 390px wide screen" width="320">

The 20 prompts you see on first launch are starter samples, marked **Sample**. Editing one removes the badge; deleting them is fine.

## Run it

There is no build step and no dependency. Either:

- double-click `index.html` (it works from `file://`), or
- serve the folder:

```bash
npm start        # python3 -m http.server 8080, then open http://localhost:8080
```

## Test it

Node 20 or newer; the tests use the built-in test runner.

```bash
npm test
```

The 48 tests cover the pure logic: template parsing and rendering, the structure checklist, diffing, search, the data model, import and export (including a hostile file that must stay inert), legacy migration, and storage failure modes.

## Stack and decisions

Vanilla HTML, CSS and JavaScript, as before. The previous version pulled Tailwind from `cdn.tailwindcss.com`, Google Fonts and Material Symbols at runtime; all of that is gone. Fonts (Inter, Space Grotesk, JetBrains Mono, all OFL, licences included) and icons are local.

The scripts are classic scripts attached to one `PV` namespace rather than ES modules. That is deliberate: browsers block module scripts on `file://`, so modules would break double-click use, and the same files can be loaded by the Node tests without a bundler.

```
index.html          shell, icon sprite, dialogs
css/styles.css      tokens, layout, components
js/lib/             pure logic: util, template, diff, search, data, storage
js/data/samples.js  starter prompts
js/ui/              dom helpers, views, detail sheet, editor, importer
js/app.js           state, routing, actions, persistence
tests/              node:test suites for js/lib
```

Rendering goes through an auto-escaping `html` tagged template, so imported or typed text cannot inject markup. The original version interpolated imported ids and token estimates straight into HTML and inline `onclick` handlers, which allowed script injection through a crafted import file; that is fixed and covered by a test.

## Data

Stored in `localStorage` under `prompt-vault:v2:*`. If you used the earlier version, its `prompts` key is read once and migrated; the old key is left untouched.

Export format (`version: 2`):

```json
{
  "app": "prompt-vault",
  "version": 2,
  "exportedAt": "2026-01-01T00:00:00.000Z",
  "prompts": [
    {
      "id": "…", "title": "…", "content": "… {{variable}} …", "model": "claude-sonnet-5-5",
      "tags": ["code"], "rating": 0, "favorite": false,
      "notes": [{ "id": "…", "text": "…", "createdAt": "2026-01-01T00:00:00.000Z" }],
      "createdAt": "…", "updatedAt": "…", "lastUsedAt": null, "uses": 0,
      "versions": []
    }
  ]
}
```

Version 1 files from the old app and bare arrays of prompts also import. Imports are limited to 5 MB and 1000 prompts, and every field is validated and normalised before it is stored.

Because the data never leaves the browser, clearing site data deletes the library. Use **Export** for backups. Storage is per browser profile; there is no sync.

## Limits

- Token counts are an estimate (about one token per four characters). They are labelled with `≈` and will differ from any real tokenizer.
- The structure checklist checks for wording such as role statements, format instructions and examples. It cannot tell you whether a prompt works.
- There is no "run this prompt" playground. Calling a model needs an API key, and a key in frontend code is exposed to everyone who opens the page, so that would need a backend proxy. The data layer is a small, separate module if you want to add one.
- Tested in Chromium (Playwright, including `file://`). Other browsers should work, as the code uses only standard features, but they were not run.
