// Folder and per-file media badges (marks) with rich multi-line mini-MediaInfo tooltips.

import { format, type Item, type Marks, type Tone } from "glint";
import {
    formatBitrate,
    formatFps,
    shortAudioSummary,
    shortSubtitlesSummary,
    shortVideoCodec,
} from "./media/format.ts";
import { inspectMedia, isMediaExtension, shortResolutionOf } from "./media/inspect.ts";
import type { MediaReport } from "./media/types.ts";
import { say } from "./words.ts";

/** Cap header reads per folder so huge directories stay instantaneous. */
const MAX_FOLDER_MEDIA = 60;

export async function mediaMarks(folder: Item, { signal }: { signal: AbortSignal }): Promise<Marks> {
    const entries = await folder.list();
    const mediaFiles = entries.filter(
        (entry) => !entry.isFolder && !entry.isOnline && entry.size > 0 && isMediaExtension(entry.type),
    );
    if (mediaFiles.length === 0) return {};

    const marks: Marks = {};
    const inspected = mediaFiles.slice(0, MAX_FOLDER_MEDIA);
    let totalDuration = 0;
    let hdrCount = 0;
    let hiResCount = 0;
    let issueCount = 0;
    let videoCount = 0;
    let audioCount = 0;

    for (const file of inspected) {
        if (signal.aborted) break;
        const report = await inspectMedia(file, { quick: true, cover: false, sidecars: false }).catch(() => null);
        if (!report || report.container.format === "Unknown") continue;

        if (report.container.duration) totalDuration += report.container.duration;
        if (report.video.length > 0) videoCount += 1;
        else if (report.audio.length > 0) audioCount += 1;
        if (report.video[0]?.hdr) hdrCount += 1;
        if (report.audioTier === "Hi-Res Lossless" || report.audio[0]?.spatial) hiResCount += 1;
        if (report.health.some((h) => h.severity === "bad" || h.severity === "warn")) issueCount += 1;

        const badge = badgeFor(report);
        if (badge) {
            marks[file.name] = { text: badge.text, tone: badge.tone, tip: tooltipFor(report) };
        }
    }

    // Folder header badge ("." — up to 40 chars).
    const parts: (string | false | undefined)[] = [
        say("{n} media", { n: mediaFiles.length }),
        totalDuration > 0 && format.duration(totalDuration),
        hdrCount > 0 && say("{n} HDR", { n: hdrCount }),
        hiResCount > 0 && hdrCount === 0 && say("{n} Hi-Res", { n: hiResCount }),
    ];
    const folderSummary = format.facts(parts);
    const tipLines = [
        videoCount > 0 && say("{n} videos", { n: videoCount }),
        audioCount > 0 && say("{n} audio files", { n: audioCount }),
        totalDuration > 0 && `${say("Total duration")}: ${format.duration(totalDuration)}`,
        hdrCount > 0 && say("{n} HDR / Dolby Vision", { n: hdrCount }),
        issueCount > 0 && say("{n} with warnings", { n: issueCount }),
        mediaFiles.length > MAX_FOLDER_MEDIA && say("Showing badges for the first {n} media files", { n: MAX_FOLDER_MEDIA }),
    ].filter((line): line is string => Boolean(line));

    marks["."] = {
        text: folderSummary,
        tone: issueCount > 0 ? "warn" : hdrCount > 0 || hiResCount > 0 ? "good" : "info",
        tip: tipLines.slice(0, 10).join("\n"),
    };

    return marks;
}

/** Chooses the single highest-signal short badge (<= 12 chars) for a media file. */
function badgeFor(report: MediaReport): { text: string; tone: Tone } | null {
    const v = report.video[0];
    const a = report.audio[0];

    if (report.container.extensionMismatch) return { text: say("Mismatch"), tone: "bad" };
    if (v?.dolbyVision) {
        const suffix = v.dolbyVision.profile === 8 && v.dolbyVision.compatId ? `.${v.dolbyVision.compatId}` : "";
        return { text: `DV ${v.dolbyVision.profile}${suffix}`, tone: "good" };
    }
    if (v?.hdr) return { text: v.hdr, tone: "good" };
    if (v?.fpsMode === "VFR") return { text: "VFR", tone: "warn" };
    if (v?.scanType === "Interlaced") return { text: say("Interlaced"), tone: "warn" };
    if (v && v.width > 0) {
        const tier = shortResolutionOf(v.displayWidth ?? v.width, v.displayHeight ?? v.height);
        if ((v.bitDepth ?? 8) >= 10) return { text: `${tier} ${v.bitDepth}b`, tone: "good" };
        if (tier === "8K" || tier === "5K" || tier === "4K") return { text: tier, tone: "info" };
        if (v.codec === "AV1" || v.codec.includes("HEVC") || v.codec.includes("ProRes")) {
            return { text: v.codec.includes("HEVC") ? "HEVC" : v.codec.includes("ProRes") ? "ProRes" : "AV1", tone: "info" };
        }
        return { text: tier, tone: "info" };
    }
    if (a?.spatial) return { text: a.spatial.includes("Atmos") ? "Atmos" : "DTS:X", tone: "good" };
    if (report.audioTier === "Hi-Res Lossless") return { text: "Hi-Res", tone: "good" };
    if (report.audioTier === "Lossless") return { text: a?.codec ?? say("Lossless"), tone: "info" };
    if (a?.bitrate) return { text: `${Math.round(a.bitrate / 1000)}k`, tone: "info" };
    return null;
}

/** Compact multi-line mini-MediaInfo card (up to 10 lines) displayed on hover. */
function tooltipFor(report: MediaReport): string {
    const lines: string[] = [];
    const v = report.video[0];
    const a = report.audio[0];

    lines.push(
        format.facts([
            report.container.format,
            report.container.duration && format.duration(report.container.duration),
            formatBitrate(report.container.bitrate),
        ]),
    );
    if (v) {
        lines.push(
            `${say("Video")}: ${format.facts([
                shortVideoCodec(v),
                v.width && `${v.displayWidth ?? v.width} × ${v.displayHeight ?? v.height}`,
                v.fps && formatFps(v.fps),
                v.bitDepth && say("{bits}-bit", { bits: v.bitDepth }),
                v.chroma,
                v.hdr,
            ])}`,
        );
    }
    if (a) {
        lines.push(`${say("Audio")}: ${shortAudioSummary(report.audio)}`);
    }
    const subs = shortSubtitlesSummary(report);
    if (subs) lines.push(`${say("Subtitles")}: ${subs}`);
    for (const note of report.health) {
        if (note.severity === "bad" || note.severity === "warn") {
            lines.push(`! ${note.label}: ${note.detail}`);
        }
    }
    return lines.slice(0, 10).join("\n");
}
