# Font Desk — Design

## What it is for

Font Desk turns Glint into a visual font browser and typography inspector for `.ttf`, `.otf`, `.ttc`, `.otc`, `.woff`, and `.woff2` files — including web fonts Windows File Explorer cannot preview at all. Everything runs in pure TypeScript with zero external binaries and zero network access.

Left out on purpose: installing fonts into the Windows registry, editing outlines, and converting binary font containers into `.woff2`.

## Where each feature lives

- **Thumbnails:** Vector `"Aa"` specimen cards drawn from each font's real glyph outlines (`glyf` quadratic Béziers, WOFF2 transformed `glyf` streams, and `CFF ` Type 2 charstrings) with automatic script fallback (Arabic, Hebrew, Cyrillic, Greek, CJK, symbols) and a crisp format/feature badge (`VAR`, `MONO`, `WOFF2`, `OTF`, `TTF`).
- **Preview:** Four-tab interactive preview in Glint's preview pane and Quick Look:
  - **Specimen** — live custom text, presets, size/tracking sliders, 5-size Waterfall, typography metric guides (Ascender, Cap, x-Height, Baseline, Descender), light/dark paper, and face switcher for `.ttc`/`.otc` collections.
  - **Glyphs** — paginated 8×6 visual glyph contact sheet filterable by Unicode block or character/`U+hex` search with exact metrics.
  - **Details** — family, weight, license classification, variable axes (`fvar`), script coverage bars (`cmap`), OpenType features (`GSUB`/`GPOS`), and vertical metrics.
  - **CSS** — copy-ready `@font-face` CSS and web-size guidance.
- **Columns & Marks:** `Family`, `Style`, `Weight`, `Glyphs`, `License`, and `Variable` columns (using fast partial SFNT reads for large uncompressed fonts), plus quiet `VAR`, `MONO`, and `WOFF2` badges.
- **Commands:** `Compare fonts…` (live multi-font specimen wall with script/license/variable/monospace filters), `Font specimen poster…` (high-res PNG/SVG export), `Audit & CSS sheet…` (web/license/duplicate audit + `fonts.css` export), and `Organize fonts…` (undoable sorting into Family/Foundry/License/Category folders with optional clean renaming via `plan()`).
- **Sidebar place (`Font Desk`) & `Ctrl+K` (`font`):** Pin recurring font folders, drop files to compare immediately, and search across saved font folders from `Ctrl+K`.

## Rights requested

- `"read": "shown"` — draw Grid thumbnails, populate list columns, and add quiet badges on open folders.
- `"read": "chosen"` — preview, compare, audit, and organize chosen font files and folders.
- `"read": "beside"` — resolve relative family subfolders beside individually selected font files.
- `"read": "picked"` — read font folders pinned to the sidebar Font Desk.
- `"write": "beside"` — save exported specimen posters (PNG/SVG) and `fonts.css` next to the fonts.
- `"plan": true` — propose folder moves and clean renames through Glint's confirmation sheet and Undo stack.

No `run` or `reach` rights are used.

## Code layout

- `font/types.ts` — shared pure metadata, outline, and OpenType feature definitions.
- `font/sfnt.ts` — SFNT, TTC/OTC, WOFF 1.0 (zlib via Glint `inflate`), and WOFF 2.0 (Brotli via native `DecompressionStream("brotli")`) container reader, plus fast partial metadata loader for columns/marks.
- `font/tables.ts` — `head`, `hhea`, `maxp`, `hmtx` (standard + WOFF2 transformed), `post`, `OS/2`, `name`, `cmap` (formats 0/4/6/12), `fvar`, `GSUB`/`GPOS`, license classifier, and script coverage analyzer.
- `font/glyf.ts` — standard TrueType simple & composite outline extractor.
- `font/woff2-glyf.ts` — W3C WOFF 2.0 transformed `glyf` stream decoder (255UInt16 + 128-entry triplet coordinates + composites).
- `font/cff.ts` — OpenType `CFF ` v1 + Type 2 Charstring cubic Bézier interpreter (including CID `FDArray`/`FDSelect`).
- `font/open.ts` — unified `parseFontBytes`, `openFont`, and `readFontMetadata` entry points.
- `font/render.ts` — vector SVG generators for Grid thumbnails, interactive specimens with metric guides, glyph sheets, 16:9 comparison tiles, and exportable posters.
- `font/organize.ts` — `@font-face` CSS generator, web/license auditor, and safe `plan()` builder.
- `pages/` — `thumbnails.ts`, `preview.ts`, `compare.ts`, `organize.ts`, and `desk.ts`.
