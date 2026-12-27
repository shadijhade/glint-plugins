// Side-by-side technical comparison engine for 2 to 10 media files.

import { format } from "glint";
import { say } from "../words.ts";
import {
    formatBitrate,
    formatFps,
    formatSampleRate,
    shortAudioSummary,
    shortSubtitlesSummary,
    shortVideoCodec,
} from "./format.ts";
import type { MediaReport } from "./types.ts";

export interface CompareRow {
    group: string;
    metric: string;
    values: string[];
    differs: boolean;
}

/** Builds structured comparison rows across `reports`, marking each row as matching or differing. */
export function buildComparison(reports: readonly MediaReport[]): CompareRow[] {
    const general = say("General");
    const video = say("Video");
    const audio = say("Audio");
    const other = say("Subtitles & Extras");

    const row = (group: string, metric: string, getter: (r: MediaReport) => string | undefined): CompareRow | null => {
        const raw = reports.map((r) => getter(r) ?? "—");
        if (raw.every((v) => v === "—")) return null;
        const unique = new Set(raw);
        return { group, metric, values: raw, differs: unique.size > 1 };
    };

    const hasVideo = reports.some((r) => r.video.length > 0);
    const hasAudio = reports.some((r) => r.audio.length > 0);
    const minSize = Math.min(...reports.map((r) => r.size).filter((s) => s > 0));

    const rows: (CompareRow | null)[] = [
        row(general, say("Container"), (r) => r.container.profile ? `${r.container.format} (${r.container.profile})` : r.container.format),
        row(general, say("File size"), (r) => {
            const base = format.size(r.size);
            if (reports.length >= 2 && minSize > 0 && r.size > minSize) {
                const pct = Math.round(((r.size - minSize) / minSize) * 100);
                return pct > 0 ? `${base} (+${pct}%)` : base;
            }
            return base;
        }),
        row(general, say("Duration"), (r) => (r.container.duration ? format.duration(r.container.duration, 1) : undefined)),
        row(general, say("Overall bitrate"), (r) => formatBitrate(r.container.bitrate)),
        row(general, say("Fast Start"), (r) =>
            r.container.fastStart === undefined ? undefined : r.container.fastStart ? say("Yes") : say("No"),
        ),
        row(general, say("Writing app"), (r) => r.container.writingApp ?? r.container.muxingApp),
    ];

    if (hasVideo) {
        rows.push(
            row(video, say("Video codec"), (r) => (r.video[0] ? shortVideoCodec(r.video[0]) : undefined)),
            row(video, say("Codec ID"), (r) => r.video[0]?.codecId),
            row(video, say("Level"), (r) => {
                const v = r.video[0];
                if (!v?.level) return undefined;
                return v.tier ? `L${v.level} (${v.tier})` : `L${v.level}`;
            }),
            row(video, say("Resolution"), (r) => {
                const v = r.video[0];
                if (!v || !v.width) return undefined;
                return `${v.width} × ${v.height}`;
            }),
            row(video, say("Resolution tier"), (r) => r.resolutionTier),
            row(video, say("Aspect ratio"), (r) => r.video[0]?.dar),
            row(video, say("Frame rate"), (r) => {
                const v = r.video[0];
                if (!v?.fps) return undefined;
                return format.facts([formatFps(v.fps), v.fpsMode]);
            }),
            row(video, say("Bit depth"), (r) => (r.video[0]?.bitDepth ? say("{bits}-bit", { bits: r.video[0].bitDepth }) : undefined)),
            row(video, say("Chroma"), (r) => r.video[0]?.chroma),
            row(video, say("Dynamic range"), (r) => (r.video[0] ? (r.video[0].hdr ?? "SDR") : undefined)),
            row(video, say("Color space"), (r) => {
                const v = r.video[0];
                if (!v) return undefined;
                return format.facts([v.colorPrimaries, v.transfer, v.colorRange]) || undefined;
            }),
            row(video, say("Scan type"), (r) => r.video[0]?.scanType),
            row(video, say("Video bitrate"), (r) => formatBitrate(r.video[0]?.bitrate)),
            row(video, say("Bits/(Pixel×Frame)"), (r) => (r.bpp !== undefined ? format.number(r.bpp, 3) : undefined)),
        );
    }

    if (hasAudio) {
        rows.push(
            row(audio, say("Audio tracks"), (r) => (r.audio.length > 0 ? String(r.audio.length) : undefined)),
            row(audio, say("Primary audio"), (r) => shortAudioSummary(r.audio)),
            row(audio, say("Audio bitrate"), (r) => formatBitrate(r.audio[0]?.bitrate)),
            row(audio, say("Sample rate"), (r) => formatSampleRate(r.audio[0]?.sampleRate)),
            row(audio, say("Audio bit depth"), (r) =>
                r.audio[0]?.bitDepth ? say("{bits}-bit", { bits: r.audio[0].bitDepth }) : undefined,
            ),
            row(audio, say("Spatial audio"), (r) => r.audio.find((a) => a.spatial)?.spatial),
        );
    }

    rows.push(
        row(other, say("Subtitles"), (r) => shortSubtitlesSummary(r)),
        row(other, say("Chapters"), (r) => (r.chapters.length > 0 ? String(r.chapters.length) : undefined)),
        row(other, say("Attachments"), (r) => (r.attachments.length > 0 ? String(r.attachments.length) : undefined)),
    );

    return rows.filter((entry): entry is CompareRow => entry !== null);
}

/** Exports a side-by-side comparison as a clean Markdown table. */
export function comparisonToMarkdown(reports: readonly MediaReport[], rows: readonly CompareRow[]): string {
    const safe = (s: string) => s.replaceAll("|", "\\|");
    const header = `| Metric | ${reports.map((r) => safe(r.name)).join(" | ")} | Status |`;
    const sep = `| :--- | ${reports.map(() => ":---").join(" | ")} | :---: |`;
    const body = rows.map(
        (r) => `| **${safe(r.metric)}** | ${r.values.map(safe).join(" | ")} | ${r.differs ? "Differs" : "Same"} |`,
    );
    return `# Media Comparison\n\n${header}\n${sep}\n${body.join("\n")}\n`;
}
