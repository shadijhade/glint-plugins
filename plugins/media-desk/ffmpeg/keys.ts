// The pictures that a video can begin with. Most say only what is different from those before them. Without encoding it
// anew, a video can begin only with one that stands for itself: a key frame.

import { run } from "glint";
import type { Clip } from "./clip.ts";

/** Whether ffmpeg can begin with each key frame of a file. In a WMV, it begins with one from seconds before. */
export function findsKeys({ format }: Clip): boolean {
    return format !== "asf";
}

export interface Key {
    /** When it is to be seen, in seconds. */
    at: number;
    /** Where ffmpeg has to begin to read for it. */
    from: number;
}

/** By how much a moment can be off that somebody typed. */
const NEARLY = 0.001;

/** How far before a moment a key frame is looked for in turn. */
const BACK = [10, 100, Infinity];

/** The last key frame until `second`. */
export async function keyUntil(clip: Clip, second: number): Promise<Key> {
    const until = second + NEARLY;
    for await (const { at, isKey } of picturesFrom(clip, until)) {
        // The index of a file leads to it at once.
        if (isKey && at <= until) return { at, from: at + NEARLY / 2 };
        break;
    }
    // What was made to be sent has no index, such as the files of camcorders. There, ffmpeg only finds a place near it.
    for (const back of BACK) {
        let last: number | undefined;
        for await (const { at, isKey } of picturesFrom(clip, until - back)) {
            if (at > until) break;
            if (isKey) last = at;
        }
        if (last !== undefined) return { at: last, from: Math.max(0, last - 0.1) };
    }
    return { at: 0, from: 0 };
}

/** The first key frame from `second` on, if there is one. */
export async function keyFrom(clip: Clip, second: number): Promise<Key | undefined> {
    for await (const { at, isKey } of picturesFrom(clip, second)) {
        if (isKey && at >= second - NEARLY) return keyUntil(clip, at);
    }
}

/** Behind the end of any video, in seconds. Now and then ffprobe says nothing at all when it isn't told an end. */
const END = 999_999;

/** The pictures of a video from about this `second` on, in the order in which the file has them. */
async function* picturesFrom({ file, video, start }: Clip, second: number) {
    const which = ["-select_streams", video?.index ?? 0, "-read_intervals", `${Math.max(0, second + start)}%${END}`];
    const what = ["-show_entries", "packet=pts_time,dts_time,flags", "-of", "csv=p=0"];
    for await (const line of run("ffprobe", ["-v", "error", ...which, ...what, file.path]).lines()) {
        const [shown, decoded, flags] = line.split(",");
        const clock = Number(shown === "N/A" ? decoded : shown);
        yield { at: clock - start, isKey: flags.startsWith("K") };
    }
}
