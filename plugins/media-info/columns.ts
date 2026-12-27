// Ten file-list columns sharing one quick header read per file through a WeakMap.

import type { Item, Value } from "glint";
import { shortAudioSummary, shortSubtitlesSummary, shortVideoCodec } from "./media/format.ts";
import { inspectMedia, isMediaExtension } from "./media/inspect.ts";
import type { MediaReport } from "./media/types.ts";
import { say } from "./words.ts";

/** Cached per-Item parse so all ten columns read each file's headers once. */
const cache = new WeakMap<Item, Promise<MediaReport | null>>();

function reportOf(item: Item): Promise<MediaReport | null> {
    if (item.isFolder || item.isOnline || item.size === 0 || !isMediaExtension(item.type)) {
        return Promise.resolve(null);
    }
    let pending = cache.get(item);
    if (!pending) {
        pending = inspectMedia(item, { quick: true, cover: false, sidecars: false }).catch(() => null);
        cache.set(item, pending);
    }
    return pending;
}

const col =
    (pick: (r: MediaReport) => Value) =>
    async (item: Item): Promise<Value> => {
        const report = await reportOf(item);
        return report ? pick(report) : null;
    };

export const columns = {
    codec: col((r) => {
        const v = r.video[0];
        if (v) return shortVideoCodec(v);
        const a = r.audio[0];
        if (a) {
            if (a.bitDepth && a.bitrateMode === "Lossless") return `${a.codec} ${a.bitDepth}-bit`;
            if (a.bitrateMode && a.bitrateMode !== "Lossless") return `${a.codec} ${a.bitrateMode}`;
            return a.codec;
        }
        return null;
    }),

    resolution: col((r) => {
        const v = r.video[0];
        if (!v || !v.width || !v.height) return null;
        return `${v.displayWidth ?? v.width} × ${v.displayHeight ?? v.height}`;
    }),

    bitrate: col((r) => {
        const bps = r.container.bitrate ?? r.video[0]?.bitrate ?? r.audio[0]?.bitrate;
        return bps && bps > 0 ? Math.round(bps / 1000) : null;
    }),

    fps: col((r) => {
        const fps = r.video[0]?.fps;
        if (!fps || !Number.isFinite(fps) || fps <= 0) return null;
        return Math.round(fps * 1000) / 1000;
    }),

    bitDepth: col((r) => {
        const bits = r.video[0]?.bitDepth ?? r.audio[0]?.bitDepth;
        return bits ? say("{bits}-bit", { bits }) : null;
    }),

    dynamicRange: col((r) => {
        const v = r.video[0];
        if (!v) return null;
        return v.hdr ?? "SDR";
    }),

    audio: col((r) => shortAudioSummary(r.audio) ?? null),

    subtitles: col((r) => shortSubtitlesSummary(r) ?? null),

    duration: col((r) => {
        const sec = r.container.duration;
        return sec && sec > 0 ? { duration: sec } : null;
    }),

    container: col((r) => (r.container.format !== "Unknown" ? r.container.format : null)),
};
