// What Media Info says to the person across all ten Glint languages.

import { words } from "glint";
import { ar } from "./words/ar.ts";
import { de } from "./words/de.ts";
import { es } from "./words/es.ts";
import { he } from "./words/he.ts";
import { pl } from "./words/pl.ts";
import { ptBR } from "./words/pt-BR.ts";
import { ru } from "./words/ru.ts";
import { tr } from "./words/tr.ts";
import { zhCN } from "./words/zh-CN.ts";

/** Sentences whose English form differs between singular and plural. */
export const en = {
    "{n} audio files": { one: "{n} audio file", other: "{n} audio files" },
    "{n} audio tracks": { one: "{n} audio track", other: "{n} audio tracks" },
    "{n} cues": { one: "{n} cue", other: "{n} cues" },
    "{n} external subtitles": { one: "{n} external subtitle", other: "{n} external subtitles" },
    "{n} files could not be read": { one: "{n} file could not be read", other: "{n} files could not be read" },
    "{n} sidecar subtitle files will move or rename alongside their videos": {
        one: "{n} sidecar subtitle file will move or rename alongside its video",
        other: "{n} sidecar subtitle files will move or rename alongside their videos",
    },
    "{n} steps applied (press Ctrl+Z in Glint to undo)": {
        one: "{n} step applied (press Ctrl+Z in Glint to undo)",
        other: "{n} steps applied (press Ctrl+Z in Glint to undo)",
    },
    "{n} subtitles": { one: "{n} subtitle", other: "{n} subtitles" },
    "{n} technical differences found.": {
        one: "{n} technical difference found.",
        other: "{n} technical differences found.",
    },
    "{n} videos": { one: "{n} video", other: "{n} videos" },
    "Compare {n} media files": { one: "Compare {n} media file", other: "Compare {n} media files" },
    "Export MediaInfo ({n} files)": { one: "Export MediaInfo ({n} file)", other: "Export MediaInfo ({n} files)" },
    "Found {n} media files": { one: "Found {n} media file", other: "Found {n} media files" },
    "Media Audit ({n} files)": { one: "Media Audit ({n} file)", other: "Media Audit ({n} files)" },
    "Media Info ({n} files)": { one: "Media Info ({n} file)", other: "Media Info ({n} files)" },
    "Rename {n} files": { one: "Rename {n} file", other: "Rename {n} files" },
    "Rename {n} files by specs": { one: "Rename {n} file by specs", other: "Rename {n} files by specs" },
    "Sort {n} files": { one: "Sort {n} file", other: "Sort {n} files" },
    "Sort {n} files into folders": { one: "Sort {n} file into a folder", other: "Sort {n} files into folders" },
};

export const say = words({ en, ar, de, es, he, pl, "pt-BR": ptBR, ru, tr, "zh-CN": zhCN });
