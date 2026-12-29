# Font Desk

Turns Glint into a visual font studio for `.ttf`, `.otf`, `.ttc`, `.otc`, `.woff`, and `.woff2` files — including web fonts that Windows File Explorer cannot preview or thumbnail. Everything renders directly from each font's own vector outlines, with zero external programs and zero network access.

## In folders

- **Vector Grid thumbnails:** Every font tile shows crisp `"Aa"` letterforms (or Arabic, Hebrew, Cyrillic, Greek, CJK, or symbol glyphs when appropriate) rendered from the font's real outlines, with a format or feature badge (`VAR`, `MONO`, `WOFF2`, `OTF`, `TTF`).
- **Columns:** Add **Family**, **Style**, **Weight**, **Glyphs**, **License**, and **Variable** to any folder's list view.
- **Quiet badges:** Marks variable (`VAR`), monospace (`MONO`), and `WOFF2` fonts right beside their names.

## Preview and Quick Look

Select any font file (or press `Space`) for four live tabs:

- **Specimen:** Type any headline, brand name, or code line, switch presets, adjust size and tracking, toggle a 5-size **Waterfall**, overlay **Metric guides** (Ascender, Cap, x-Height, Baseline, Descender), switch light/dark paper, and pick faces inside `.ttc`/`.otc` collections.
- **Glyphs:** Browse a paginated visual glyph contact sheet by Unicode block or search a character / `U+hex` codepoint to inspect its glyph ID, advance width, and bounding box.
- **Details:** Family, weight, category, license badge (SIL OFL, Apache 2.0, MIT, Commercial…), compression savings, variable axes (`fvar`), script coverage bars, and OpenType features (`GSUB`/`GPOS`).
- **CSS:** Copy-ready `@font-face` CSS (including variable weight ranges) with web-size guidance.

## Commands

Right-click font files or a folder of fonts and choose:

- **Compare fonts…** Test one phrase live across up to 80 fonts in a visual 16:9 specimen gallery, filter by script, license, variable, or monospace, copy combined `@font-face` CSS, or save specimen posters.
- **Font specimen poster…** Export a high-resolution 1200 × 860 specimen poster as **PNG** or **SVG** next to the font.
- **Audit & CSS sheet…** Spot oversized web fonts, missing `.woff2` companions, commercial/unknown licenses, and duplicate faces, and save a ready-to-use `fonts.css`.
- **Organize fonts…** Sort messy font folders by Family, Foundry, License, or Category — with optional clean renaming (`Family Style.ext`) — through Glint's undoable `plan()` (`Ctrl+Z` reverts everything).

## Font Desk in the sidebar & `Ctrl+K`

Open **Font Desk** in the sidebar to pin your font folders, drop files to compare instantly, and search across saved libraries with `font <name>` in `Ctrl+K`.

## Good to know

- Runs 100% offline inside Glint's sandbox with zero external binaries.
- Uncompressed fonts up to 48 MB are supported (Grid thumbnails skip files above 20 MB to keep scrolling smooth). Cloud-only files are never downloaded automatically.
- Static variable fonts render at their default axis coordinates; color bitmap/COLR layers render their base vector outlines.
