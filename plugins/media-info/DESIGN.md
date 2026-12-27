# Media Info — Design

## Purpose

**Media Info** brings deep, zero-dependency MediaInfo inspection to Glint's preview pane, Quick Look, file-list
columns, folder/file badges, and batch workflows — without requiring FFmpeg, ffprobe, or MediaInfo CLI on the PC.

Unlike **Media Desk** (which edits, cuts, shrinks, converts, and joins media via FFmpeg), **Media Info** is a
read-only technical analyzer, auditor, comparator, compatibility checker, exporter, and spec-based organizer.

## Where each feature lives

- **Preview (`Media Info`):** Four-tab inspector (`Overview`, `Tracks`, `Chapters & Tags`, `Report`) designed to stay
  clear in Glint's narrow preview pane and expand cleanly in Quick Look.
- **Columns (10):** `Codec`, `Resolution`, `Bitrate (kbit/s)`, `Frame rate`, `Bit depth`, `Dynamic range`, `Audio`,
  `Subtitles`, `Duration`, and `Container`. All ten share one header read per file through a `WeakMap<Item, Promise>`.
- **Marks:** Per-file quality and diagnostic badges (`DV 8.1`, `HDR10+`, `HDR10`, `HLG`, `4K 10-bit`, `Hi-Res`,
  `Atmos`, `VFR`, `Interlaced`, `Mismatch`) with multi-line mini-MediaInfo tooltips, plus a folder summary badge (`"."`).
- **Commands (5):**
  1. `Inspect media…` — single-file deep view or recursive folder audit dashboard with codec/resolution charts, health
     diagnostics, drill-down, and report export.
  2. `Compare media…` — side-by-side technical diff of 2 to 10 media files with bitrate bars and Markdown export.
  3. `Check compatibility…` — evaluates files against real-world playback targets (Web, Apple/QuickTime, TV/Direct Play,
     Video Editing/NLE, Messaging).
  4. `Organize by specs…` — undoable (`plan`) rename-by-template or sort-into-folders by resolution, codec, HDR,
     container, or audio tier, keeping matching sidecar subtitles paired.
  5. `Export MediaInfo…` — copies or writes MediaInfo text, JSON, CSV, or Markdown reports beside the media.
- **Sidebar place (`Media Info`):** Drop-zone workspace (`ui.dropped`) to inspect, compare, audit, check
  compatibility, or export files dragged from any folder.

## Rights (`may`)

- `read: "shown"` — read container headers in open folders for columns and marks.
- `read: "chosen"` — inspect media files and folders chosen for previews or commands.
- `read: "beside"` — discover external sidecar subtitles (`.srt`, `.ass`, `.vtt`, `.sub`, `.sup`) beside videos.
- `write: "beside"` — write exported `.txt`, `.json`, `.csv`, `.md`, and chapter files beside chosen media.
- `plan: true` — propose undoable renames and folder moves in `Organize by specs…`.

No `run`, `reach`, `write: "chosen"`, or `agents` rights are needed.

## Architecture

Imports flow one way: `main.ts` -> `pages/` / `columns.ts` / `marks.ts` -> `media/`.

- `media/types.ts` — unified `MediaReport` model and supported extension lists.
- `media/reader.ts` — bounded random-access `FileSource`, `SliceReader`, and `BitReader` (including Exp-Golomb).
- `media/codecs.ts` — bitstream and codec config parsers (`avcC` + H.264 SPS, `hvcC` + HEVC SPS, `av1C`, `vpcC`,
  `dvcC`/`dvvC` Dolby Vision, `esds` AAC, `dac3`/`dec3` AC-3/E-AC-3/Atmos, `alac`, `OpusHead`, Vorbis, H.273 colors).
- `media/iso.ts` — ISOBMFF parser (MP4, M4V, MOV, M4A, M4B, 3GP, 3G2, F4V) with O(1) `mdat` skipping, Fast Start
  detection, `stts` CFR/VFR FPS, rotation matrix, Nero/QuickTime chapters, iTunes & QuickTime metadata, cover art.
- `media/ebml.ts` — Matroska / WebM parser (MKV, MKA, WebM) with `SeekHead` jumping, `Colour`/HDR mastering metadata,
  Dolby Vision `BlockAdditionMapping`, `Chapters`, per-track `Tags` (`BPS`, `NUMBER_OF_FRAMES`), and `Attachments`.
- `media/riff.ts` — RIFF AVI (OpenDML, FourCC, `WAVEFORMATEXTENSIBLE`), WAV/RF64 (BWF `bext`, `cue`, `LIST INFO`,
  `id3`), and AIFF/AIFC (80-bit extended float sample rate).
- `media/audio.ts` — MP3 (ID3v2/v1, MPEG frame header, Xing/Info/VBRI/LAME), FLAC (`STREAMINFO`, Vorbis comments,
  cuesheet, picture), Ogg (Opus, Vorbis, Theora, FLAC, tail granule duration), raw ADTS AAC, and Apple CAF.
- `media/other.ts` — ASF/WMV/WMA (GUID header objects), FLV (AMF0 `onMetaData` + sequence headers), MPEG-TS/M2TS
  (188/192-byte PAT/PMT + PCR/PTS duration).
- `media/sidecars.ts` — external subtitle discovery beside videos and in `Subs`/`Subtitles`.
- `media/inspect.ts` — magic-byte sniffer, container dispatcher, derived metrics (BPP, tiers, health diagnostics).
- `media/format.ts` — MediaInfo text tree, JSON, CSV, Markdown, OGM chapters, and one-line summaries.
- `media/compat.ts`, `media/compare.ts`, `media/organize.ts` — pure analysis and planning engines.
- `media/languages.ts` — ISO 639-1/639-2/BCP-47 normalization and localized names.
- `words.ts`, `words/*.ts` — all user-facing strings in Glint's 10 languages.
