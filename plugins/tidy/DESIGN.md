# Tidy — Design

## What it is for

Tidy organizes cluttered Windows folders — such as Downloads, Desktop, Screenshots, and project drop folders — using built-in smart recipes, offline filename topic clustering, reusable custom rules, and optional assistance from the person's own coding agent. Every move, rename, and recycle is previewed first and carried out through Glint's undoable `plan()` (`Ctrl+Z` takes the entire sweep back).

Left out on purpose: background watching or scheduled sweeps (Glint plugins run only when asked), permanent deletion, and external binaries.

## Where each feature lives

- **Commands:** `Tidy up…` (files or folders, full workbench) and `Spring clean…` (folders, opens directly in clutter-sweep mode).
- **Sidebar place (`Tidy`):** Manages recurring folders ("Tidy Desks") with live clutter counts, one-click **Sweep all**, drag-and-drop staging (`ui.dropped`), the custom rules manager, and recent run history.
- **Marks:** Active only on folders the person pinned to their Tidy Desk (returns `{}` everywhere else so normal folders stay quiet). Shows a header badge (`12 to tidy` / `All tidy`) and short destination marks on matching files.
- **Search (`tidy`):** Lets the person jump from `Ctrl+K` straight into any pinned Tidy Desk or open the sidebar Desk.

## Rights requested

- `"read": "chosen"` — read files and folders chosen for a command, and let the agent peek at thumbnails/PDF page 1/text when asked.
- `"read": "beside"` — resolve relative subfolders beside individually selected files, reuse existing folder casing, and compare numbered copies against originals beside them.
- `"read": "picked"` — read folders added to the sidebar Tidy Desk.
- `"read": "shown"` — render live badges on pinned Tidy Desk folders.
- `"plan": true` — propose moves, renames, and recycles through Glint's confirmation sheet and Undo stack.
- `"agents": true` — offer sandboxed MCP tools to the person's local agent (Claude Code, Gemini CLI, OpenCode) when they press a button in the Agent tab.

No `write`, `run`, or `reach` rights are used.

## Code layout

- `tidy/types.ts` — shared pure types (`Proposal`, `CustomRule`, `DeskConfig`, `Scope`, `RecipeOptions`).
- `tidy/safety.ts` — Windows filename and relative-path guardrails (blocks illegal chars, reserved names, `..` traversal, renaming into programs/scripts, and protected agent/system files).
- `tidy/kinds.ts` — multilingual classification for screenshots, paperwork, installers, archives, media, code, assets, temp/unfinished downloads, and copy-name patterns.
- `tidy/clean-name.ts` — URL decoding, copy-chain removal, repeated-extension collapse, casing, and date prefixes.
- `tidy/clusters.ts` — offline filename tokenizer and topic/project prefix clusterer.
- `tidy/rules.ts` — priority-ordered custom rule matcher, template expander, starter pack, and validated JSON import/export.
- `tidy/recipes.ts` — all eight built-in recipes (`downloads`, `clusters`, `timeline`, `polish`, `kind`, `extension`, `unbox`, `spring`).
- `tidy/collect.ts` — safe scope collector (hidden/link filtering, shallow wrapper/empty-folder inspection, and BLAKE3 hash verification for `(1)` duplicate downloads).
- `tidy/plan.ts` — ordered `Step[]` builder (renames -> moves -> recycles) and visual destination summary (`ui.bars`).
- `tidy/storage.ts` — versioned `store` persistence for desks, rules, run history, and badge preference.
- `pages/tidy.ts` — main workbench with live impact bars, grouped selectable plan table, row menu, and plan edit Undo/Redo.
- `pages/agent.ts` — sandboxed agent controller and four MCP tools (`list_files`, `peek_file`, `propose`, `clear_proposals`).
- `pages/rules-ui.ts` — shared custom rules editor and JSON import/export UI.
- `pages/desk.ts` — sidebar Tidy Desk place with Drop-to-Tidy and Sweep All.
- `pages/marks.ts` & `pages/search.ts` — pinned desk marks and `Ctrl+K` search.

## Key decisions

- **Rename + Move in one `plan()`:** Glint's `Places` tracks renamed items across subsequent steps, so Tidy emits all renames before moves and moves before recycles (for unboxed wrappers), giving one confirmation dialog and one `Ctrl+Z` undo.
- **Safe Spring Clean:** Numbered copies such as `report (1).pdf` are only proposed for recycling when their size and BLAKE3 hash match the original beside them; unfinished downloads are only flagged when older than 24 hours; `desktop.ini` is never flagged so custom folder icons stay intact.
- **Sandboxed Agent Tools:** File names and peeked contents are framed as untrusted data, cloud-only files (`isOnline`) are never downloaded during peeking, and every agent proposal passes the exact same `safety.ts` validator before appearing in the review table.
