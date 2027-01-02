# Tidy

Organizes messy folders — Downloads, Desktop, Screenshots, and project drop folders — in one reviewable, undoable sweep. Nothing touches disk until you review the plan and agree, and one `Ctrl+Z` in Glint takes the entire sweep back.

## Commands

Right-click a folder, the empty space inside an open folder, or selected files and choose:

- **Tidy up…** Opens the Tidy workbench with three ways to organize:
  - **Recipes:** Eight instant offline presets:
    - **Downloads Desk** — routes screenshots by month, invoices and receipts into Paperwork by year, plus Installers, Archives, Pictures, Videos, Audio, Documents, Code & Data, Assets, and stale temp downloads.
    - **Topic Clusters** — automatically spots loose files that share a project or subject prefix (`acme_logo.png`, `acme-brief.pdf`, `acme-invoice.pdf`) and groups them into clean folders while leaving unique files alone.
    - **Timeline Archive** — files items by `2026\2026-12`, `2026\12`, `2026`, or age shelves (*This week*, *This month*, *Earlier this year*, *Archive*), optionally leaving recent files untouched.
    - **Name Polish** — decodes `%20` web names, removes `Copy of` chains and doubled extensions (`.jpg.jpg`), normalizes casing, and can prefix modified dates.
    - **By Kind** & **By Extension** — clean category folders or one folder per file extension.
    - **Unbox Wrappers** — lifts lone files out of single-file wrapper subfolders (like `report\report\report.pdf`) and recycles the empty shells.
    - **Spring Clean** — finds stale unfinished downloads (older than 1 day), old installers, empty folders, and duplicate numbered downloads (`report (1).pdf`) verified byte-for-byte with BLAKE3 against the original beside them.
  - **Custom rules:** Build reusable rules matching file kind, extensions, wildcards or `/regex/`, age, and size. Move, rename, move + rename, or recycle using templates (`{year}`, `{month}`, `{date}`, `{kind}`, `{ext}`, `{clean}`, `{kebab}`, `{parent}`), with one-click starter rules and JSON copy/import.
  - **Agent:** Ask your own local agent (Claude Code, Gemini CLI, or OpenCode) in plain words. It inspects thumbnails of images, page 1 of PDFs, and opening text of documents through Tidy's own tools, then populates the review table for you to approve or tweak before applying.
- **Spring clean…** Opens a folder straight into clutter-sweep mode.

## Tidy Desk in the sidebar

Open **Tidy** in the sidebar to pin recurring folders (such as Downloads and Desktop), see live counts of items ready to tidy, sweep all desks in one confirmation, drag and drop files directly onto the page to tidy them, manage custom rules, and view recent tidy history.

Type `tidy` in `Ctrl+K` to jump straight to any saved desk.

Pinned desk folders also show quiet live badges in Glint's file list (`12 to tidy` or `All tidy`, plus short destination chips on matching files). Ordinary folders stay untouched, and badges can be switched off at any time from the Tidy Desk page.

## Good to know

- **Always reversible:** Every change runs through Glint's native plan confirmation and `Ctrl+Z` Undo. Files are moved to the Recycle Bin, never permanently deleted.
- **Zero external programs and zero network access:** Tidy does everything itself, on your PC. The optional Agent tab uses whichever local agent you already have signed in on your PC, only when you press a button.
- **Safe by default:** Symbolic links, hidden files (unless switched on), active downloads modified within the last 24 hours, `.git`/tool folders, and `desktop.ini` are left alone. Cloud-only files are never downloaded when peeking or hashing duplicates.
- **No extension hijacking:** Renames preserve each file's extension and cannot turn a document into a program, script, or agent configuration file.
