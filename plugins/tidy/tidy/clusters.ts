// Offline smart topic & project clusterer: groups loose files that share a meaningful project or subject prefix.

import type { Item } from "glint";
import { cleanStemOf } from "./clean-name.ts";
import { sanitizeSegment } from "./safety.ts";

/** Generic camera, OS, download, and version tokens that should never become topic folders. */
const NOISE_TOKENS = new Set([
    "img", "image", "images", "pic", "pics", "photo", "photos", "dsc", "dcim", "pxl", "vid", "video", "mov",
    "clip", "audio", "rec", "recording", "voice", "screen", "screenshot", "screenshots", "capture", "snip",
    "scan", "scanned", "doc", "docs", "document", "documents", "file", "files", "download", "downloads",
    "untitled", "new", "old", "final", "draft", "edit", "edited", "copy", "backup", "bak", "temp", "tmp",
    "export", "exported", "output", "import", "archive", "backup", "latest", "updated", "fixed", "clean",
    "test", "demo", "sample", "example", "misc", "other", "data", "report", "notes", "note", "list",
    "sheet", "slides", "presentation", "meeting", "invoice", "receipt", "statement", "contract", "resume",
    "logo", "icon", "banner", "cover", "thumb", "thumbnail", "preview", "asset", "assets", "setup",
    "installer", "portable", "release", "build", "dist", "win", "win64", "x64", "x86", "arm64", "windows",
    "the", "and", "for", "with", "from", "this", "that", "version", "ver", "rev", "part", "page",
]);

/** Matches pure numbers, dates, timestamps, UUID fragments, resolutions, or version tags (v2, r3). */
const NUMERIC_OR_VERSION = /^(?:\d+|v\d+(?:\.\d+)*|r\d+|p\d+|ep?\d+|\d{3,4}[x×]\d{3,4}|[0-9a-f]{8,})$/i;

export interface ClusterAssignment {
    readonly item: Item;
    readonly folder: string;
    readonly topic: string;
}

interface Tokenized {
    readonly item: Item;
    readonly tokens: readonly { raw: string; key: string }[];
}

/** Splits a cleaned filename stem into meaningful words (handling spaces, dashes, dots, and camelCase). */
export function extractTokens(item: Pick<Item, "name" | "stem" | "type" | "isFolder">): { raw: string; key: string }[] {
    const cleaned = cleanStemOf(item, true)
        .replace(/([a-z])([A-Z])/g, "$1 $2")
        .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2");
    const parts = cleaned.split(/[\s._\-()[\]{},;+]+/).filter(Boolean);
    const out: { raw: string; key: string }[] = [];
    for (const raw of parts) {
        const key = raw.toLowerCase();
        if (key.length < 2) continue;
        if (NUMERIC_OR_VERSION.test(key)) continue;
        if (NOISE_TOKENS.has(key)) continue;
        out.push({ raw, key });
    }
    return out;
}

/** Picks the nicest display casing for a topic key from the actual filenames (or existing folders). */
function labelForTopic(
    keys: readonly string[],
    originals: readonly string[][],
    existingFolders: ReadonlyMap<string, string>,
): string {
    const joined = keys.join(" ");
    const existing = existingFolders.get(joined);
    if (existing) return existing;

    const words = keys.map((key, index) => {
        const seen = originals.map((tokens) => tokens[index]).filter(Boolean);
        // Prefer an uppercase acronym or title-cased form if the files already used it consistently.
        const uppercase = seen.find((word) => word === word.toUpperCase() && word.length <= 5);
        if (uppercase) return uppercase;
        const titled = seen.find((word) => word.charAt(0) === word.charAt(0).toUpperCase());
        if (titled) return titled;
        return key.charAt(0).toUpperCase() + key.slice(1);
    });
    return sanitizeSegment(words.join(" "));
}

/**
 * Automatically discovers shared topic/project folders across loose `files`.
 *
 * Strategy:
 * 1. First matches files against existing subfolders in `existingFolders` when a leading token matches.
 * 2. Next discovers shared 2-word leading topics (such as "Rome Trip") held by >= `minClusterSize` files.
 * 3. Finally discovers shared 1-word leading topics (such as "Acme") held by >= `minClusterSize` files.
 * Files with no shared topic stay untouched rather than being dumped into a catch-all bucket.
 */
export function clusterFiles(
    files: readonly Item[],
    existingFolders: ReadonlyMap<string, string>,
    minClusterSize = 2,
): ClusterAssignment[] {
    const threshold = Math.max(2, Math.floor(minClusterSize));
    const tokenized: Tokenized[] = files.map((item) => ({ item, tokens: extractTokens(item) }));
    const assigned = new Map<string, ClusterAssignment>();

    // Phase 1: Match files whose leading 2-word or 1-word topic already has a dedicated folder in this directory.
    for (const { item, tokens } of tokenized) {
        if (tokens.length === 0) continue;
        const twoKey = tokens.length >= 2 ? `${tokens[0].key} ${tokens[1].key}` : "";
        const existingTwo = twoKey ? existingFolders.get(twoKey) : undefined;
        if (existingTwo) {
            assigned.set(item.path, { item, folder: existingTwo, topic: existingTwo });
            continue;
        }
        const existingOne = existingFolders.get(tokens[0].key);
        if (existingOne) {
            assigned.set(item.path, { item, folder: existingOne, topic: existingOne });
        }
    }

    // Phase 2: Shared 2-word leading topics among remaining files.
    const twoGroups = new Map<string, Tokenized[]>();
    for (const entry of tokenized) {
        if (assigned.has(entry.item.path) || entry.tokens.length < 2) continue;
        const key = `${entry.tokens[0].key} ${entry.tokens[1].key}`;
        const list = twoGroups.get(key) ?? [];
        list.push(entry);
        twoGroups.set(key, list);
    }
    for (const [key, members] of twoGroups) {
        if (members.length < threshold) continue;
        const label = labelForTopic(
            key.split(" "),
            members.map((m) => [m.tokens[0].raw, m.tokens[1].raw]),
            existingFolders,
        );
        if (!label) continue;
        for (const member of members) {
            assigned.set(member.item.path, { item: member.item, folder: label, topic: label });
        }
    }

    // Phase 3: Shared 1-word leading topics among remaining files.
    const oneGroups = new Map<string, Tokenized[]>();
    for (const entry of tokenized) {
        if (assigned.has(entry.item.path) || entry.tokens.length === 0) continue;
        const key = entry.tokens[0].key;
        const list = oneGroups.get(key) ?? [];
        list.push(entry);
        oneGroups.set(key, list);
    }
    for (const [key, members] of oneGroups) {
        if (members.length < threshold) continue;
        const label = labelForTopic(
            [key],
            members.map((m) => [m.tokens[0].raw]),
            existingFolders,
        );
        if (!label) continue;
        for (const member of members) {
            assigned.set(member.item.path, { item: member.item, folder: label, topic: label });
        }
    }

    return files.flatMap((file) => {
        const hit = assigned.get(file.path);
        return hit ? [hit] : [];
    });
}
