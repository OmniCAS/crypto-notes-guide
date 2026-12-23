# crypto-notes 导读

A Chinese guide to [anthropics/crypto-notes](https://github.com/anthropics/crypto-notes): 222 research notes in
cryptography and theoretical computer science, each signed "By Claude", with papers, code and Lean proofs. The site
groups the notes the way the repository's own index (note 000017) does, gives every note a page with a Chinese title
and one-line summary, the original README and file list beside it, and an in-depth guide (它问什么 / 它的回答 /
关键想法 / Lean 做到了哪一步 / 怎么看这个结论) for the notes guided so far.

## Layout

| Path | What |
|---|---|
| `scripts/sync.sh` | clone or update upstream into `upstream/crypto-notes` (Markdown-only partial clone; `--full` for everything) |
| `scripts/extract.py` | from the clone: `data/notes.json`, `data/index.json`, `data/upstream.json`, and a copy of every Markdown file in `data/upstream/` |
| `scripts/assets.py` | lists the figures the Markdown uses; copy them from a full clone into `data/upstream/` |
| `data/zh.json` | Chinese titles, one-line summaries, section and page names |
| `guides/<id>.md` | the in-depth guides; `guides/_intro.md`, `_about.md`, `_groups/<group>.md` for the other pages |
| `site/` | `groups.json` (group names and the sections of the 16 applied notes), `style.css`, `app.js` |
| `scripts/build.mjs` | static site into `dist/` |

```
npm install
npm run dev      # http://localhost:10393/, rebuilds on change
npm run check    # build + tests
```

## Updating when upstream changes

`sh scripts/sync.sh && python3 scripts/extract.py`, then `git diff --stat data/` shows the notes that are new or
changed; write or revise only those guides and Chinese lines, copy new figures, build, check.

## Licence

Upstream content (`data/upstream/`) is MIT or CC0 as stated by upstream (`data/upstream/LICENSE-*`). The guides,
Chinese text and code of this repository are MIT.
