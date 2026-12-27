// Discovers external sidecar subtitle files beside a video (and inside a nearby Subs / Subtitles subfolder).

import { type Item, itemAt } from "glint";
import { normalizeLanguage } from "./languages.ts";
import { SIDECAR_SUBTITLE_TYPES, type SidecarSubtitle } from "./types.ts";

const SUB_EXTS = new Set<string>(SIDECAR_SUBTITLE_TYPES);
const SUB_FOLDERS = new Set(["subs", "subtitles", "subtitle", "captions"]);

const SUB_FORMAT_NAMES: Record<string, string> = {
    srt: "SubRip (SRT)",
    ass: "ASS",
    ssa: "SSA",
    vtt: "WebVTT",
    sub: "MicroDVD / VobSub",
    idx: "VobSub Index",
    sup: "PGS (SUP)",
    lrc: "Lyrics (LRC)",
};

/**
 * Finds external subtitles matching `item` in its parent folder and in any direct `Subs`/`Subtitles` folder.
 * Requires `"read": "beside"`. Failures (e.g. unreadable folder) return an empty list quietly.
 */
export async function findSidecarSubtitles(item: Item, countCues = true): Promise<SidecarSubtitle[]> {
    if (!item.parent) return [];
    const stemLower = item.stem.toLowerCase();
    const results: SidecarSubtitle[] = [];

    try {
        const parent = await itemAt(item.parent);
        if (!parent || !parent.isFolder) return [];
        const entries = await parent.list();

        for (const entry of entries) {
            if (!entry.isFolder && SUB_EXTS.has(entry.type)) {
                const matched = matchSidecar(entry, stemLower);
                if (matched) {
                    if (countCues) matched.cueCount = await estimateCueCount(entry);
                    results.push(matched);
                }
            }
        }

        // Also inspect a direct `Subs` or `Subtitles` folder beside the video (depth <= 2 for read:beside).
        for (const entry of entries) {
            if (!entry.isFolder || !SUB_FOLDERS.has(entry.name.toLowerCase())) continue;
            try {
                const subEntries = await entry.list();
                for (const sub of subEntries) {
                    if (sub.isFolder || !SUB_EXTS.has(sub.type)) continue;
                    const matched = matchSidecar(sub, stemLower, entry.name) ?? matchGenericInSubfolder(sub, entry.name);
                    if (matched) {
                        if (countCues) matched.cueCount = await estimateCueCount(sub);
                        results.push(matched);
                    }
                }
            } catch {
                // Ignore inaccessible subfolder.
            }
        }
    } catch {
        return [];
    }

    return results.sort((a, b) => a.name.localeCompare(b.name));
}

function matchSidecar(entry: Item, videoStemLower: string, subfolder?: string): SidecarSubtitle | null {
    const stemLower = entry.stem.toLowerCase();
    if (stemLower !== videoStemLower && !stemLower.startsWith(`${videoStemLower}.`) && !stemLower.startsWith(`${videoStemLower}_`) && !stemLower.startsWith(`${videoStemLower}-`)) {
        return null;
    }
    const suffix = stemLower.slice(videoStemLower.length);
    const meta = parseSubtitleTokens(suffix);
    return {
        name: entry.name,
        path: entry.path,
        format: SUB_FORMAT_NAMES[entry.type] ?? entry.type.toUpperCase(),
        size: entry.size,
        language: meta.language,
        forced: meta.forced,
        sdh: meta.sdh,
        subfolder,
    };
}

/** Matches language-only files inside a dedicated Subs/ folder (e.g. `Subs/English.srt`, `Subs/ar.forced.srt`). */
function matchGenericInSubfolder(entry: Item, subfolder: string): SidecarSubtitle | null {
    const meta = parseSubtitleTokens(entry.stem.toLowerCase());
    if (!meta.language && !meta.forced && !meta.sdh) return null;
    return {
        name: entry.name,
        path: entry.path,
        format: SUB_FORMAT_NAMES[entry.type] ?? entry.type.toUpperCase(),
        size: entry.size,
        language: meta.language,
        forced: meta.forced,
        sdh: meta.sdh,
        subfolder,
    };
}

const LANGUAGE_WORDS: Record<string, string> = {
    english: "en",
    arabic: "ar",
    german: "de",
    deutsch: "de",
    spanish: "es",
    espanol: "es",
    french: "fr",
    francais: "fr",
    italian: "it",
    japanese: "ja",
    korean: "ko",
    chinese: "zh",
    russian: "ru",
    portuguese: "pt",
    polish: "pl",
    turkish: "tr",
    hebrew: "he",
    dutch: "nl",
    swedish: "sv",
    norwegian: "no",
    finnish: "fi",
    hindi: "hi",
    persian: "fa",
    farsi: "fa",
    ukrainian: "uk",
};

function parseSubtitleTokens(suffix: string): { language?: string; forced?: boolean; sdh?: boolean } {
    const tokens = suffix.split(/[._\-\s()[\]]+/).filter(Boolean);
    let language: string | undefined;
    let forced: boolean | undefined;
    let sdh: boolean | undefined;

    for (const token of tokens) {
        if (token === "forced" || token === "signs" || token === "foreign") {
            forced = true;
        } else if (token === "sdh" || token === "hi" || token === "cc" || token === "hoH") {
            sdh = true;
        } else if (!language) {
            if (LANGUAGE_WORDS[token]) {
                language = LANGUAGE_WORDS[token];
            } else if (/^[a-z]{2,3}$/.test(token)) {
                language = normalizeLanguage(token);
            }
        }
    }
    return { language, forced, sdh };
}

/** Counts subtitle cues for small text-based sidecars (< 1 MB). */
async function estimateCueCount(item: Item): Promise<number | undefined> {
    if (item.isOnline || item.size === 0 || item.size > 1024 * 1024) return undefined;
    if (item.type !== "srt" && item.type !== "vtt" && item.type !== "ass" && item.type !== "ssa") return undefined;
    try {
        const text = await item.text();
        if (item.type === "srt" || item.type === "vtt") {
            const matches = text.match(/-->/g);
            return matches ? matches.length : undefined;
        }
        const matches = text.match(/^Dialogue:/gm);
        return matches ? matches.length : undefined;
    } catch {
        return undefined;
    }
}
