// Ways to encode a sound.

import type { Sound } from "./clip.ts";
import type { Quality } from "./encoders.ts";
import type { Options } from "./run.ts";

export type SoundCodec = "aac" | "mp3" | "opus" | "vorbis" | "flac" | "pcm";

/** How many bits each channel gets in a second. */
const BITS: Record<"aac" | "opus", Record<Quality, number>> = {
    aac: { high: 128_000, good: 80_000, small: 48_000 },
    opus: { high: 96_000, good: 64_000, small: 40_000 },
};

/** The numbers that LAME and Vorbis have for their qualities. The one's best is 0, and the other's is 10. */
const LEVELS: Record<"mp3" | "vorbis", Record<Quality, number>> = {
    mp3: { high: 0, good: 2, small: 5 },
    vorbis: { high: 8, good: 6, small: 3 },
};

/**
 * What takes a `sound` along into another file of the `type` that it is in. It is copied, but for two kinds in an AVI:
 * ffmpeg would write wrong times for them, and they would play too fast.
 */
export function takenAlong(sound: Sound, type: string): Options {
    const isMistimed = type === "avi" && /^(aac|mp2)$/.test(sound.codec);
    return isMistimed ? soundOptions("mp3", sound, "high") : { c: "copy" };
}

/** What makes a `sound` one of this `codec`. */
export function soundOptions(codec: SoundCodec, { channels, bits }: Sound, quality: Quality): Options {
    const isDeep = bits > 16;
    switch (codec) {
        case "aac":
            return { c: "aac", b: BITS.aac[quality] * channels };
        case "opus": {
            // It knows no speakers at the sides. When ffmpeg is told how many there are, it takes those at the back.
            const ac = [1, 2, 6, 8].includes(channels) ? channels : 2;
            return { c: "libopus", b: BITS.opus[quality] * ac, ac, ar: 48_000 };
        }
        case "mp3":
            return { c: "libmp3lame", q: LEVELS.mp3[quality] };
        case "vorbis":
            return { c: "libvorbis", q: LEVELS.vorbis[quality] };
        case "flac":
            return { c: "flac", sample_fmt: isDeep ? "s32" : "s16" };
        case "pcm":
            return { c: isDeep ? "pcm_s24le" : "pcm_s16le" };
    }
}
