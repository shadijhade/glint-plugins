// How a video becomes smaller: what of it fits below a size, and what that does to its picture.

import type { Clip, Sound, Video } from "../ffmpeg/clip.ts";
import { CONTAINERS, fits, streamArgs, type Container } from "../ffmpeg/containers.ts";
import type { Aim, Codec, Quality } from "../ffmpeg/encoders.ts";
import { pictureOptions, sideOf } from "../ffmpeg/pictures.ts";
import { make, type Command, type Options, type Tell } from "../ffmpeg/run.ts";
import { soundOptions } from "../ffmpeg/sounds.ts";
import { say } from "../words.ts";
import { lengthOf, type Part } from "./parts.ts";

export type VideoClip = Clip & { video: Video };

/** The usual short sides of a picture. */
export const SIDES: readonly number[] = [2160, 1440, 1080, 720, 480, 360, 240];

/** How many bits a second an H.264 needs to look good, with 1920 × 1080 pixels and 30 pictures a second. */
const GOOD = 1_900_000;

/** How many bits the codecs need for the same picture, against H.264. */
const NEEDS: Record<Codec, number> = { h264: 1, hevc: 0.65, av1: 0.6, vp9: 0.65 };

/** With fewer bits a second, nothing can be made out in a picture. */
const LEAST = 40_000;

/** What of a size goes to what. */
export interface Share {
    /** Bits a second. */
    picture: number;
    sound: number;
    /** The short side of the picture. */
    side: number;
    looks: "good" | "soft" | "poor";
}

/** What a video can have below `limit` bytes, unless it is too long for that. A `side` of 0 leaves the choice to this. */
export function shareOf(
    { video, sounds, seconds }: VideoClip,
    limit: number,
    codec: Codec,
    side: number,
): Share | undefined {
    // Where everything is in the file has to be written there, too.
    const all = (limit * 8 * 0.98 - 40_000) / seconds - 6_000;
    const sound = sounds.length > 0 ? soundShare(all) : 0;
    const picture = all - sound;
    if (picture < LEAST) return undefined;
    const richness = (side: number) => picture / bitsForGood(video, side, codec);
    // With fewer than about half of the bits that it needs, a picture looks better when it is made smaller. So says VMAF.
    const sides = [sideOf(video), ...SIDES.filter((one) => one < sideOf(video))];
    const best = sides.find((one) => (side > 0 ? one <= side : richness(one) >= 0.45)) ?? sides[sides.length - 1];
    // On a screen, one that was made smaller than 1080p is seen as large as before, and looks softer than that.
    const rich = richness(Math.max(best, Math.min(sideOf(video), 1080)));
    return { picture, sound, side: best, looks: rich >= 1 ? "good" : rich >= 0.25 ? "soft" : "poor" };
}

/** The more there is for all, the more of it the sound gets. */
function soundShare(all: number): number {
    if (all < 300_000) return 48_000;
    if (all < 600_000) return 64_000;
    return all < 1_500_000 ? 96_000 : 128_000;
}

/** How many bits a second a picture needs to look good. That grows slower than the number of its pixels. */
function bitsForGood(video: Video, side: number, codec: Codec): number {
    const { width, height, framesPerSecond } = video;
    const pixels = width * height * (side / sideOf(video)) ** 2 * (framesPerSecond || 30);
    return GOOD * NEEDS[codec] * (pixels / (1920 * 1080 * 30)) ** 0.75;
}

/** What is to become of a video. */
export interface Smaller {
    aim: Aim;
    side: number;
    sound(sound: Sound): Options;
}

/** Encodes a video, or a `part` of it. A sound that has fewer bits already is copied. */
export function shrunk(clip: VideoClip, to: Container, encoder: string, smaller: Smaller, part?: Part): Command {
    const streams = streamArgs(clip, to, {
        picture: (video) => pictureOptions(video, encoder, smaller.aim, smaller.side),
        sound: (sound) => {
            const options = smaller.sound(sound);
            const isSmall = sound.bitsPerSecond !== undefined && sound.bitsPerSecond <= Number(options.b);
            return isSmall && fits(sound, to) ? { c: "copy" } : options;
        },
    });
    const times = part ? ["-ss", `${part.from}`, "-to", `${part.to}`] : [];
    return { args: [...times, "-i", clip.file.path, ...streams] };
}

/** The `clip` with nothing but its picture and its first sound, for a file that has to stay below a size. */
export function bare(clip: VideoClip): VideoClip {
    const sounds = clip.sounds.slice(0, 1);
    return { ...clip, streams: [clip.video, ...sounds], sounds };
}

/** Writes a video of a `share` at `path`. What comes out larger than `limit` bytes is made again with fewer bits. */
export async function makeBelow(
    path: string,
    limit: number,
    share: Share,
    commandFor: (smaller: Smaller) => Command,
    tell: Tell,
): Promise<void> {
    const sound = ({ channels }: Sound) => ({ c: "aac", b: share.sound, ac: Math.min(2, channels) });
    let bitsPerSecond = share.picture;
    for (let attempt = 0; attempt < 3; attempt += 1) {
        const bytes = await make(path, commandFor({ aim: { bitsPerSecond }, side: share.side, sound }), tell);
        if (bytes <= limit) return;
        bitsPerSecond *= (limit / bytes) * 0.95;
    }
    throw new Error(say("It doesn't get small enough. Take fewer lines, or allow more"));
}

/** Writes a smaller video at `path`, unless it comes out as large as the one that it is made of. */
export async function makeSmaller(path: string, { file }: VideoClip, command: Command, tell: Tell): Promise<void> {
    const bytes = await make(path, command, tell);
    if (bytes > file.size * 0.98) throw new Error(say("It doesn't get smaller with these settings"));
}

/** What a video of a `quality` is to become. A `side` of 0 leaves its picture as large as it is. */
export function ofQuality(quality: Quality, side: number, to: Container): Smaller {
    const sound = (sound: Sound) => soundOptions(to.sound[1], sound, quality);
    return { aim: { quality }, side: side || Infinity, sound };
}

/** About how many bytes a video comes to. Three short parts of it are encoded for that, and thrown away. */
export async function estimate(clip: VideoClip, encoder: string, smaller: Smaller): Promise<number> {
    const bytesOf = (part?: Part) => {
        const { args } = shrunk(clip, CONTAINERS.mkv, encoder, smaller, part);
        // Windows throws away what is written to `NUL`.
        return make("NUL", { args: [...args, "-f", "matroska"] }, async () => {});
    };
    // Parts say nothing about a video when nobody knows how long it is.
    if (clip.seconds === 0) return bytesOf();
    const parts = samplesOf(clip.seconds);
    let bytes = 0;
    for (const part of parts) bytes += await bytesOf(part);
    return Math.round((bytes / lengthOf(parts)) * clip.seconds);
}

/** Parts that stand for all of so many seconds. */
function samplesOf(seconds: number): Part[] {
    if (seconds <= 12) return [{ from: 0, to: seconds }];
    return [0.1, 0.45, 0.8].map((at) => ({ from: at * seconds, to: at * seconds + 3 }));
}
