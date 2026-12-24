// The formats together: which one a file has, and one made into another.

import { readAss, writeAss } from "./ass.ts";
import type { Format, Subtitles } from "./cue.ts";
import { translated } from "./markup.ts";
import { readSrt, writeSrt } from "./srt.ts";
import { readVtt, writeVtt } from "./vtt.ts";

export const FORMATS: readonly { value: Format; label: string }[] = [
    { value: "srt", label: "SRT" },
    { value: "vtt", label: "WebVTT" },
    { value: "ass", label: "ASS" },
];

const WAYS = {
    srt: { read: readSrt, write: writeSrt },
    vtt: { read: readVtt, write: writeVtt },
    ass: { read: readAss, write: writeAss },
};

/** The format of files whose names end in `type`. */
export function formatOf(type: string): Format {
    const format = FORMATS.find(({ value }) => value === type)?.value;
    if (!format) throw new TypeError(`There is no format "${type}"`);
    return format;
}

export const readSubtitles = (text: string, format: Format): Subtitles => WAYS[format].read(text);
export const writeSubtitles = (subtitles: Subtitles): string => WAYS[subtitles.format].write(subtitles);

/** The same subtitles in another format, in the order of their times and without those that have no text. */
export function converted({ format, cues }: Subtitles, to: Format): Subtitles {
    const own = cues
        .map(({ start, end, text }) => ({ start, end, text: translated(text, format, to) }))
        .filter(({ text }) => text !== "")
        .sort((one, other) => one.start - other.start);
    return { format: to, head: "", tail: "", cues: own };
}
