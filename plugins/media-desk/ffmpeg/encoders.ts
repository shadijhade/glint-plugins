// Ways to encode a picture: with the graphics card when it can do that, and else without it.

import { Exited, run, store } from "glint";
import { say } from "../words.ts";
import { versionOfFfmpeg, type Options } from "./run.ts";

export type Codec = "h264" | "hevc" | "av1" | "vp9";

/** How good something looks and sounds. */
export type Quality = "high" | "good" | "small";

/** What a picture becomes: of a quality, or with so many bits for each second. */
export type Aim = { quality: Quality } | { bitsPerSecond: number };

/** The encoders of each codec, those of graphics cards first. The last one does without. */
const ENCODERS: Record<Codec, readonly string[]> = {
    h264: ["h264_nvenc", "h264_qsv", "h264_amf", "libx264"],
    hevc: ["hevc_nvenc", "hevc_qsv", "hevc_amf", "libx265"],
    av1: ["av1_nvenc", "av1_qsv", "av1_amf", "libsvtav1"],
    vp9: ["libvpx-vp9"],
};

/** The numbers with which each of them gives the same quality, as VMAF measures it. */
const LEVELS: Record<string, Record<Quality, number>> = {
    libx264: { high: 19, good: 23, small: 28 },
    libx265: { high: 19, good: 23, small: 28 },
    libsvtav1: { high: 21, good: 28, small: 42 },
    "libvpx-vp9": { high: 22, good: 28, small: 40 },
    h264_nvenc: { high: 23, good: 28, small: 33 },
    hevc_nvenc: { high: 23, good: 29, small: 34 },
    av1_nvenc: { high: 28, good: 35, small: 43 },
    h264_qsv: { high: 19, good: 22, small: 27 },
    hevc_qsv: { high: 19, good: 22, small: 27 },
    av1_qsv: { high: 19, good: 22, small: 27 },
    h264_amf: { high: 20, good: 24, small: 29 },
    hevc_amf: { high: 20, good: 24, small: 29 },
    // These go to 255.
    av1_amf: { high: 85, good: 112, small: 165 },
};

/** What encoders have in common that are libraries, or that are of one maker's cards. */
interface Family {
    level(level: number): Options;
    /** On average so many bits for each second, and nowhere many more. */
    rate(bits: number): Options;
    /** The names for pixels with 8 bits for each color, and with 10. */
    pixels: readonly [string, string];
}

const LIBRARY: Family = {
    level: (level) => ({ crf: level }),
    rate: (bits) => ({ b: bits, maxrate: 2 * bits, bufsize: 4 * bits }),
    pixels: ["yuv420p", "yuv420p10le"],
};

/** The library for AV1 refuses to be told both of an average and of the most. */
const AV1_LIBRARY: Family = { ...LIBRARY, rate: (bits) => ({ b: bits }) };

/** The families of cards, by what the names of their encoders end with. */
const CARDS: Record<string, Family> = {
    nvenc: {
        level: (level) => ({ rc: "vbr", cq: level, b: 0, preset: "p5" }),
        rate: (bits) => ({ rc: "vbr", b: bits, maxrate: 2 * bits, bufsize: 4 * bits, preset: "p5" }),
        pixels: ["yuv420p", "p010le"],
    },
    qsv: {
        level: (level) => ({ global_quality: level }),
        rate: (bits) => ({ b: bits, maxrate: 2 * bits, bufsize: 4 * bits }),
        pixels: ["nv12", "p010le"],
    },
    amf: {
        level: (level) => ({ rc: "cqp", qp_i: level, qp_p: level }),
        rate: (bits) => ({ rc: "vbr_peak", b: bits, maxrate: 2 * bits, bufsize: 4 * bits }),
        pixels: ["nv12", "p010le"],
    },
};

/** What some libraries need besides, for a good speed. */
const SPEEDS: Record<string, Options> = {
    libsvtav1: { preset: 8 },
    "libvpx-vp9": { deadline: "good", "cpu-used": 4, "row-mt": 1 },
};

/** What makes a picture with an `encoder` as the `aim` says. It `isDeep` when its colors have more than 8 bits. */
export function encodingOptions(encoder: string, aim: Aim, isDeep: boolean): Options {
    const { level, rate, pixels } = familyOf(encoder);
    const how = "quality" in aim ? level(LEVELS[encoder][aim.quality]) : rate(Math.round(aim.bitsPerSecond));
    return { c: encoder, ...SPEEDS[encoder], ...how, pix_fmt: pixels[isDeep ? 1 : 0] };
}

export function isOfCard(encoder: string): boolean {
    return Object.values(CARDS).includes(familyOf(encoder));
}

function familyOf(encoder: string): Family {
    return CARDS[encoder.replace(/.*_/, "")] ?? (encoder === "libsvtav1" ? AV1_LIBRARY : LIBRARY);
}

/** What is kept of the encoders that were tried: those that work, with the ffmpeg of this version. */
interface Tried {
    version: string;
    working: Partial<Record<Codec, string[]>>;
}

const TRIED = "encoders";

/** The encoders of a `codec` that work on this PC. They are tried once, and what came of that is kept. */
export async function encodersFor(codec: Codec): Promise<string[]> {
    const version = await versionOfFfmpeg();
    const kept: Tried | null = await store.get(TRIED);
    const working = kept?.version === version ? kept.working : {};
    const known = working[codec];
    if (known) return known;
    const works = await Promise.all(ENCODERS[codec].map(isWorking));
    const found = ENCODERS[codec].filter((_, number) => works[number]);
    await store.set(TRIED, { version, working: { ...working, [codec]: found } });
    return found;
}

/** Tries an encoder with a few black pictures. ffmpeg lists those of all cards, whether there is one or not. */
async function isWorking(encoder: string): Promise<boolean> {
    const black = ["-f", "lavfi", "-i", "color=c=black:s=320x240:r=30:d=0.3"];
    const to = ["-pix_fmt", familyOf(encoder).pixels[0], "-c:v", encoder, "-f", "null", "-"];
    try {
        await run("ffmpeg", ["-nostdin", "-loglevel", "error", ...black, ...to]);
        return true;
    } catch (error) {
        if (error instanceof Exited) return false;
        throw error;
    }
}

/** Has `work` done with an encoder of the `codec`: the card's if that `mayUseCard`, and the next one when it fails. */
export async function withEncoder<Made>(
    codec: Codec,
    mayUseCard: boolean,
    work: (encoder: string) => Promise<Made>,
): Promise<Made> {
    const encoders = await encodersFor(codec);
    const usable = encoders.filter((encoder) => mayUseCard || !isOfCard(encoder));
    const last = usable.pop();
    if (!last) throw new Error(say("This ffmpeg can't write that. The one in Glint's Settings, Tools, can"));
    for (const encoder of usable) {
        try {
            return await work(encoder);
        } catch (error) {
            // A card has its limits, such as how large a picture can be.
            if (!(error instanceof Exited)) throw error;
        }
    }
    return work(last);
}
