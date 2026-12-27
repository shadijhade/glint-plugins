# Media Info

Deep technical MediaInfo for videos and audio right inside Glint's preview pane, Quick Look, file-list columns, badges,
and batch tools — built with pure container and bitstream parsers, with no external programs to install.

## Preview pane and Quick Look

Select any video or audio file and switch the preview header to **Media Info** (Glint remembers your choice as you move
through the folder):

- **Overview:** One-line spec summary, container and Fast Start status, video codec/profile/level/resolution/FPS/bit
  depth/HDR, primary audio and subtitle summary, embedded cover art, bitrate breakdown bars, and instant health alerts
  (VFR, interlaced, container mismatch, missing audio, Apple `hev1` tag, 10-bit H.264, embedded GPS location, external
  subtitles).
- **Tracks:** Full breakdown of every video, audio, embedded subtitle, external sidecar subtitle (`.srt`, `.ass`,
  `.vtt`, `.sub`, `.sup` beside the video or in `Subs/`), and MKV attachment (fonts, covers).
- **Chapters & Tags:** Timecoded chapter list with copy and OGM `.txt` export, plus all container and stream tags
  (including ReplayGain / R128 loudness and GPS coordinates).
- **Report:** Classic MediaInfo-style text tree and structured JSON with one-click copy.

## Columns and badges

Adds ten sortable columns to Glint's file list (each file's header is read once across all columns): **Codec**,
**Resolution**, **Bitrate (kbit/s)**, **Frame rate**, **Bit depth**, **Dynamic range**, **Audio**, **Subtitles**,
**Duration**, and **Container**.

Adds at-a-glance badges beside media files (`DV 8.1`, `HDR10`, `HLG`, `4K 10b`, `Atmos`, `Hi-Res`, `VFR`, `Interlaced`,
`Mismatch`) with multi-line mini-MediaInfo tooltips on hover, plus a folder summary badge above the list.

## Right-click commands and sidebar workbench

- **Inspect media…** Deep view for one file, or a recursive folder audit dashboard with codec and resolution charts,
  library health warnings, file drill-down, and CSV/JSON/Markdown catalog export.
- **Compare media…** Side-by-side technical diff of 2 to 10 encodes or releases with size delta, bitrate bars,
  differences-only filter, and Markdown export.
- **Check compatibility…** Evaluates files for Web & Browsers, Apple & QuickTime (including `hev1` vs `hvc1`), TV &
  Direct Play, Video Editing (NLE), and Messaging & Chat.
- **Organize by specs…** Safe, undoable (`Ctrl+Z`) rename-by-template (`{name} [{res} {codec} {hdr}]`) or
  sort-into-folders by resolution, codec, dynamic range, container, or audio tier, keeping matching sidecar subtitles
  paired.
- **Export MediaInfo…** Copies or saves MediaInfo text, JSON, CSV, or Markdown reports beside your media.
- **Media Info** in the sidebar: drag and drop any media files from anywhere to inspect, compare, or check
  compatibility.

## Good to know

- Supports MP4, M4V, MOV, MKV, WebM, AVI, WMV, ASF, FLV, F4V, 3GP, 3G2, MTS, M2TS, OGV, MP3, M4A, M4B, FLAC, WAV/RF64,
  Ogg, Opus, WMA, AIFF/AIFC, MKA, raw ADTS AAC, and CAF.
- Reads only container headers, seek tables, and codec configuration boxes (`avcC`, `hvcC`, `av1C`, `vpcC`, `dvcC`,
  `esds`, `dac3`, `dec3`, `alac`, `OpusHead`, `STREAMINFO`), so multi-gigabyte 4K files open in milliseconds.
- Recordings ending in `.ts` are not claimed, because most `.ts` files in folders are TypeScript source code.
- Requires no external binaries (`ffmpeg`, `ffprobe`, or `mediainfo`), makes no network requests, and never modifies
  your media files in place.
