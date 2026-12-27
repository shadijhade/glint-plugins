// Safe, undoable rename-by-specs and sort-into-folders planner (keeps matching sidecar subtitles paired).

import type { Item, Step } from "glint";
import { shortResolutionOf } from "./inspect.ts";
import type { MediaReport } from "./types.ts";

export type SortBy = "resolution" | "codec" | "hdr" | "container" | "audio";

export interface PlannedChange {
    item: Item;
    report: MediaReport;
    from: string;
    to: string;
    folder?: string;
    changed: boolean;
    sidecarSteps: Step[];
    mainStep?: Step;
}

const RESERVED_WIN = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

/** Sanitizes a single Windows path segment cleanly without losing readability. */
export function sanitizeName(raw: string): string {
    let clean = raw
        .replace(/[<>:"/\\|?*\x00-\x1f]/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .replace(/[. ]+$/, "");
    if (!clean || RESERVED_WIN.test(clean)) clean = `${clean || "media"}_file`;
    return clean;
}

/** Short clean codec token for filenames and folder names ("HEVC", "H264", "AV1", "FLAC"). */
export function codecToken(report: MediaReport): string {
    const v = report.video[0];
    if (v) {
        if (v.codec.includes("HEVC")) return "HEVC";
        if (v.codec.includes("H.264")) return "H264";
        if (v.codec.includes("ProRes")) return "ProRes";
        if (v.codec.includes("DNxHD")) return "DNxHD";
        return sanitizeName(v.codec.split(" ")[0]);
    }
    const a = report.audio[0];
    if (a) return sanitizeName(a.codec.split(" ")[0]);
    return sanitizeName(report.container.format);
}

/** Short audio token for rename templates ("Atmos", "DTS-HD", "AAC 5.1", "FLAC 24bit"). */
export function audioToken(report: MediaReport): string {
    const a = report.audio[0];
    if (!a) return "";
    if (a.spatial) return a.spatial.includes("Atmos") ? "Atmos" : "DTS-X";
    const ch = a.channelLayout?.includes("7.1")
        ? "7.1"
        : a.channelLayout?.includes("5.1")
          ? "5.1"
          : a.channels === 2
            ? "2.0"
            : a.channels === 1
              ? "1.0"
              : "";
    const parts = [a.codec.split(" ")[0], ch, a.bitDepth && a.bitDepth >= 24 ? `${a.bitDepth}bit` : ""].filter(Boolean);
    return parts.join(" ");
}

/** Expands a rename pattern like `{name} [{res} {codec} {hdr}]` into a safe filename with original extension. */
export function renderTemplate(pattern: string, item: Item, report: MediaReport): string {
    const v = report.video[0];
    const a = report.audio[0];
    const res = v && v.width ? shortResolutionOf(v.displayWidth ?? v.width, v.displayHeight ?? v.height) : "";
    const dims = v && v.width ? `${v.displayWidth ?? v.width}x${v.displayHeight ?? v.height}` : "";
    const bits = v?.bitDepth ? `${v.bitDepth}bit` : a?.bitDepth ? `${a.bitDepth}bit` : "";
    const hdr = v?.dolbyVision ? "DV" : v?.hdr ? v.hdr : "";
    const fps = v?.fps ? `${Math.round(v.fps)}fps` : "";
    const br = report.container.bitrate
        ? report.container.bitrate >= 1_000_000
            ? `${(report.container.bitrate / 1_000_000).toFixed(1)}Mbps`
            : `${Math.round(report.container.bitrate / 1_000)}kbps`
        : "";
    const yearTag =
        report.tags.find((t) => t.key === "Year" || t.key === "Date")?.value.match(/\b(19|20)\d{2}\b/)?.[0] ??
        (report.container.created ? String(report.container.created.getUTCFullYear()) : "");

    const tokens: Record<string, string> = {
        "{name}": item.stem,
        "{res}": res,
        "{dims}": dims,
        "{codec}": codecToken(report),
        "{bits}": bits,
        "{hdr}": hdr,
        "{fps}": fps,
        "{audio}": audioToken(report),
        "{bitrate}": br,
        "{container}": report.container.format,
        "{year}": yearTag,
    };

    let text = pattern;
    for (const [key, val] of Object.entries(tokens)) {
        text = text.replaceAll(key, val);
    }

    // Collapse empty brackets/parens and double spaces left by optional empty tokens like `{hdr}`.
    text = text
        .replace(/\[\s*\]/g, "")
        .replace(/\(\s*\)/g, "")
        .replace(/\[\s+/g, "[")
        .replace(/\s+\]/g, "]")
        .replace(/\(\s+/g, "(")
        .replace(/\s+\)/g, ")")
        .replace(/\s{2,}/g, " ")
        .trim();

    const stem = sanitizeName(text || item.stem);
    return item.type ? `${stem}.${item.type}` : stem;
}

/** Computes target subfolder name for a given sort criterion. */
export function sortFolderFor(report: MediaReport, by: SortBy): string {
    const v = report.video[0];
    if (by === "resolution") {
        if (!v || !v.width) return "Audio";
        return shortResolutionOf(v.displayWidth ?? v.width, v.displayHeight ?? v.height);
    }
    if (by === "codec") {
        return codecToken(report);
    }
    if (by === "hdr") {
        if (!v) return "Audio";
        if (v.dolbyVision) return "Dolby Vision";
        if (v.hdr) return v.hdr;
        return "SDR";
    }
    if (by === "container") {
        return sanitizeName(report.container.format);
    }
    // by === "audio"
    return sanitizeName(report.audioTier ?? "No Audio");
}

/** Builds a collision-free rename plan (including paired sidecar subtitles in the same folder). */
export function buildRenamePlan(
    entries: readonly { item: Item; report: MediaReport }[],
    pattern: string,
    includeSidecars: boolean,
): PlannedChange[] {
    const used = new Set<string>();
    const results: PlannedChange[] = [];

    for (const { item, report } of entries) {
        const desired = renderTemplate(pattern, item, report);
        let finalName = desired;
        const folderKey = item.parent.toLowerCase();
        let suffix = 2;
        while (used.has(`${folderKey}\\${finalName.toLowerCase()}`)) {
            const dot = desired.lastIndexOf(".");
            finalName = dot > 0 ? `${desired.slice(0, dot)} (${suffix})${desired.slice(dot)}` : `${desired} (${suffix})`;
            suffix += 1;
        }
        used.add(`${folderKey}\\${finalName.toLowerCase()}`);

        const changed = finalName !== item.name;
        const sidecarSteps: Step[] = [];
        if (changed && includeSidecars) {
            const newStem = item.type ? finalName.slice(0, -(item.type.length + 1)) : finalName;
            for (const sc of report.sidecars) {
                if (sc.subfolder) continue; // Only rename sidecars in the same folder.
                const tail = sc.name.slice(item.stem.length);
                const newSubName = `${newStem}${tail}`;
                if (newSubName !== sc.name) {
                    sidecarSteps.push({ rename: sc.path, to: newSubName });
                }
            }
        }
        results.push({
            item,
            report,
            from: item.name,
            to: finalName,
            changed,
            mainStep: changed ? { rename: item, to: finalName } : undefined,
            sidecarSteps,
        });
    }
    return results;
}

/** Builds a sort-into-folders move plan (keeping direct sidecar subtitles alongside their videos). */
export function buildSortPlan(
    entries: readonly { item: Item; report: MediaReport }[],
    by: SortBy,
    includeSidecars: boolean,
): PlannedChange[] {
    return entries.map(({ item, report }) => {
        const folder = sortFolderFor(report, by);
        const dest = item.beside(folder);
        const sidecarSteps: Step[] = [];
        if (includeSidecars) {
            for (const sc of report.sidecars) {
                if (sc.subfolder) continue;
                sidecarSteps.push({ move: sc.path, to: dest });
            }
        }
        return {
            item,
            report,
            from: item.name,
            to: `${folder}\\${item.name}`,
            folder,
            changed: true,
            mainStep: { move: item, to: dest },
            sidecarSteps,
        };
    });
}
