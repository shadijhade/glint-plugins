// The types of files, what can be in each of them, and how a new file is put together.

import type { Clip, Sound, Stream, Video } from "./clip.ts";
import type { Codec } from "./encoders.ts";
import { optionArgs, type Options } from "./run.ts";
import type { SoundCodec } from "./sounds.ts";

/** A type of file that others can be made into. */
export type Type = "mp4" | "webm" | "mkv" | "mov" | "mp3" | "m4a" | "flac" | "wav" | "opus" | "ogg";

export interface Container {
    picture?: Takes<Codec>;
    sound: Takes<SoundCodec>;
    subtitles?: Takes<"mov_text" | "webvtt" | "srt">;
    /** What else can be in it: the cover of a song, or the fonts for subtitles. */
    extra?: "cover" | "attachment";
    /** Whether it is built as an MP4 is. */
    isMp4?: boolean;
    args?: readonly string[];
}

/** What a type of file takes as it is, and what is made of all else. */
type Takes<Becomes> = readonly [fits: RegExp, becomes: Becomes];

export const CONTAINERS: Record<Type, Container> = {
    mp4: {
        picture: [/^(h264|hevc|av1)$/, "h264"],
        sound: [/^(aac|mp3|ac3|eac3|alac)$/, "aac"],
        subtitles: [/^mov_text$/, "mov_text"],
        extra: "cover",
        isMp4: true,
        // What it begins with is written last. In front, a video can be watched while it still comes over the internet.
        args: ["-f", "mp4", "-movflags", "+faststart"],
    },
    webm: {
        picture: [/^(vp8|vp9|av1)$/, "vp9"],
        sound: [/^(opus|vorbis)$/, "opus"],
        subtitles: [/^webvtt$/, "webvtt"],
    },
    mkv: {
        picture: [/./, "h264"],
        sound: [/./, "aac"],
        subtitles: [/^(subrip|ass|ssa|webvtt|hdmv_pgs_subtitle|dvd_subtitle|dvb_subtitle)$/, "srt"],
        extra: "attachment",
    },
    mov: {
        picture: [/^(h264|hevc|prores|dnxhd|mjpeg)$/, "h264"],
        sound: [/^(aac|mp3|ac3|eac3|alac|pcm_[sf]\d\d[lb]e)$/, "aac"],
        subtitles: [/^mov_text$/, "mov_text"],
        isMp4: true,
        // The second one keeps what Apple's cameras write: the device, the place and the time there.
        args: ["-movflags", "+faststart+use_metadata_tags"],
    },
    mp3: { sound: [/^mp3$/, "mp3"], extra: "cover" },
    m4a: { sound: [/^(aac|alac)$/, "aac"], extra: "cover", isMp4: true, args: ["-movflags", "+faststart"] },
    flac: { sound: [/^flac$/, "flac"], extra: "cover" },
    // A usual one can't say that it has more than 4 GB. Only those that do are written in the newer way.
    wav: { sound: [/^pcm_(u8|s16le|s24le|s32le|f32le)$/, "pcm"], args: ["-rf64", "auto"] },
    opus: { sound: [/^opus$/, "opus"] },
    ogg: { sound: [/^(vorbis|opus|flac)$/, "vorbis"] },
};

/** Any other type, as `avi`. It takes what was in such a file before. */
const OTHER: Container = { picture: [/./, "h264"], sound: [/./, "mp3"], subtitles: [/./, "srt"] };

/** Those types that are another name for a known one, or that take no MP3. */
const MORE: Record<string, Container> = {
    m4v: CONTAINERS.mp4,
    m4b: CONTAINERS.m4a,
    flv: { ...OTHER, sound: [/./, "aac"] },
    "3gp": { ...OTHER, sound: [/./, "aac"] },
};

const BY_TYPE = new Map(Object.entries({ ...CONTAINERS, ...MORE }));

/** What a file of this `type` can have in it. */
export function containerOf(type: string): Container {
    return BY_TYPE.get(type) ?? OTHER;
}

/** The type of a file that takes the place of the `clip` once all of it is encoded anew. Old types aren't written then. */
export function typeAnew({ file, video }: Clip): string {
    if (Object.values(CONTAINERS).includes(containerOf(file.type))) return file.type;
    if (video) return "mp4";
    return file.type.startsWith("aif") ? "wav" : "m4a";
}

/** The codec for a picture that doesn't fit into a file. H.264 can't show what needs an HDR screen. */
export function codecFor(video: Video | undefined, { picture }: Container): Codec {
    const codec = picture?.[1] ?? "h264";
    return video?.hdr && codec === "h264" ? "hevc" : codec;
}

/** Whether a `stream` can be copied into such a file. */
export function fits(stream: Stream, to: Container): boolean {
    switch (stream.kind) {
        case "video":
            return stream.isTimed && to.picture !== undefined && to.picture[0].test(stream.codec);
        case "audio":
            return to.sound[0].test(stream.codec);
        case "subtitle":
            return to.subtitles !== undefined && to.subtitles[0].test(stream.codec);
        default:
            return stream.kind === to.extra;
    }
}

/** Subtitles that are letters. Those of discs are pictures, which can't be written another way. */
const TEXT = /^(subrip|ass|ssa|webvtt|mov_text|text)$/;

/** Whether such a file can have what a `stream` has, copied or written another way. */
function canHave(stream: Stream, to: Container): boolean {
    switch (stream.kind) {
        case "video":
            return to.picture !== undefined;
        case "audio":
            return true;
        case "subtitle":
            return fits(stream, to) || (to.subtitles !== undefined && TEXT.test(stream.codec));
        default:
            return fits(stream, to);
    }
}

/** What such a file can have of what is in a `clip`. One for sound alone has a single track. */
export function streamsFor({ streams, sounds }: Clip, to: Container): Stream[] {
    return streams.filter((stream) => {
        const isOneMore = stream.kind === "audio" && !to.picture && stream !== sounds[0];
        return canHave(stream, to) && !isOneMore;
    });
}

/** What becomes of what is in a clip. All that isn't said here is copied. */
export interface Making {
    picture?(video: Video): Options;
    sound?(sound: Sound): Options;
    /** What is said about subtitles besides. */
    subtitles?: Options;
    /** The number of the input that a stream comes from. Without this, all are from the first one. */
    from?(stream: Stream): number;
}

/** The letters by which ffmpeg knows the kinds of streams. */
const LETTERS: Record<Stream["kind"], string> = {
    video: "v",
    cover: "v",
    audio: "a",
    subtitle: "s",
    attachment: "t",
    data: "d",
};

/** The arguments that put what is in a `clip` into a new file. */
export function streamArgs(clip: Clip, to: Container, making: Making = {}): string[] {
    const counts = new Map<string, number>();
    const args = streamsFor(clip, to).flatMap((stream) => {
        const letter = LETTERS[stream.kind];
        const number = counts.get(letter) ?? 0;
        counts.set(letter, number + 1);
        const input = making.from?.(stream) ?? 0;
        return ["-map", `${input}:${stream.index}`, ...optionArgs(become(stream, to, making), `${letter}:${number}`)];
    });
    return [...args, ...(to.args ?? [])];
}

const COPY: Options = { c: "copy" };

function become(stream: Stream, to: Container, making: Making): Options {
    const { picture = () => COPY, sound = () => COPY, subtitles } = making;
    switch (stream.kind) {
        case "video":
            return known(picture(stream), stream, to);
        case "audio":
            return sound(stream);
        case "subtitle":
            return { c: fits(stream, to) ? "copy" : (to.subtitles?.[1] ?? "copy"), ...subtitles };
        case "cover":
            // An MP4 can't have any other.
            const isKnown = !to.isMp4 || /^(mjpeg|png|bmp)$/.test(stream.codec);
            return { c: isKnown ? "copy" : "mjpeg", disposition: "attached_pic" };
        default:
            return COPY;
    }
}

/** Apple's players and Windows' only know H.265 in an MP4 when it is called `hvc1` there. */
export function known(options: Options, { codec }: Video, { isMp4 }: Container): Options {
    const isHevc = options.c === "copy" ? codec === "hevc" : /hevc|x265/.test(`${options.c}`);
    return isMp4 && isHevc ? { ...options, tag: "hvc1" } : options;
}
