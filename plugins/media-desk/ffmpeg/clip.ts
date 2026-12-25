// What is in a video or in a sound file, as ffprobe tells it.

import { run, type Item } from "glint";
import { say } from "../words.ts";
import { make } from "./run.ts";

/** A video or a sound file. */
export interface Clip {
    file: Item;
    /** What ffmpeg calls its type. */
    format: string;
    /** How long it is, in seconds. It is 0 when there is nothing in it, or nothing that says when it is to be seen. */
    seconds: number;
    /** What its clock says when it begins. All other moments here are counted from 0 on. */
    start: number;
    /** All that is in it, in its order. */
    streams: Stream[];
    /** The moving picture. The cover of a song isn't one. */
    video?: Video;
    sounds: Sound[];
    chapters: Chapter[];
    /** What is written about all of it. */
    tags: Record<string, string>;
    /** Where ffmpeg finds these tags. In an Ogg, they belong to its first stream. */
    tagsAt: "g" | "s:0";
}

/** Something that is in a file: its picture, a sound, or what goes with them. */
export type Stream = Video | Sound | Other;

interface Basics {
    /** Its number in the file. */
    index: number;
    codec: string;
    /** All that has to be the same in streams that are to follow one another without being encoded anew. */
    setting: string;
    bitsPerSecond?: number;
    /** How long it is, in seconds, if the file says so. A sound can end before the picture does. */
    seconds?: number;
    tags: Record<string, string>;
}

export interface Video extends Basics {
    kind: "video";
    /** Its size as it is seen: a phone writes its videos lying on their side, and by how much they are to be turned. */
    width: number;
    height: number;
    framesPerSecond: number;
    /** How many bits each color has. */
    bits: number;
    /** How its light is written, when that is brighter than on usual screens. */
    hdr?: "HDR10" | "HLG";
    isInterlaced: boolean;
    /** Whether one can tell when each picture is to be seen. If not, it can't be copied into another type of file. */
    isTimed: boolean;
}

export interface Sound extends Basics {
    kind: "audio";
    channels: number;
    layout?: string;
    samplesPerSecond: number;
    /** How many bits each sample has. It is 0 for codecs that don't count that way. */
    bits: number;
}

export interface Other extends Basics {
    kind: "subtitle" | "attachment" | "data" | "cover";
}

export interface Chapter {
    start: number;
    end: number;
    title?: string;
}

/** How wide a tile with a picture of it is for its height. Upright ones would make the rows too high. */
export const ratioOf = ({ video }: Clip): number | undefined => video && Math.max(1, video.width / video.height);

/** What ffprobe writes, as far as it is read here. */
interface Told {
    format: { format_name: string; duration?: string; start_time?: string; tags?: Record<string, string> };
    streams: ToldStream[];
    chapters: { start_time: string; end_time: string; tags?: Record<string, string> }[];
}

interface ToldStream {
    index: number;
    codec_type?: string;
    codec_name?: string;
    codec_tag_string?: string;
    extradata_hash?: string;
    time_base?: string;
    duration?: string;
    bit_rate?: string;
    width?: number;
    height?: number;
    sample_aspect_ratio?: string;
    avg_frame_rate?: string;
    r_frame_rate?: string;
    pix_fmt?: string;
    color_transfer?: string;
    field_order?: string;
    channels?: number;
    channel_layout?: string;
    sample_rate?: string;
    bits_per_sample?: number;
    bits_per_raw_sample?: string;
    disposition?: { attached_pic?: number };
    side_data_list?: { rotation?: number }[];
    tags?: Record<string, string>;
}

const PROBE = "-v warning -print_format json -show_data_hash md5 -show_format -show_streams -show_chapters".split(" ");

/** What ffprobe says when a file doesn't say how long it is. It goes by the first moment then, which can be far off. */
const GUESSED = /Estimating duration from bitrate/;

/** The ways to write light that need an HDR screen. */
const HDR: Record<string, Video["hdr"]> = { smpte2084: "HDR10", "arib-std-b67": "HLG" };

export async function clipOf(file: Item): Promise<Clip> {
    const { text, errors } = await run("ffprobe", [...PROBE, file.path]);
    const { format, streams: told, chapters }: Told = JSON.parse(text);
    const streams = told.map((stream) => streamOf(stream, format.format_name));
    if (!streams.some(({ kind }) => kind === "video" || kind === "audio")) {
        throw new Error(say("There is no video and no sound in it"));
    }
    const start = Number(format.start_time) || 0;
    const isOgg = format.format_name === "ogg";
    return {
        file,
        format: format.format_name,
        seconds: (!GUESSED.test(errors) && Number(format.duration)) || (await measured(file)),
        start,
        streams,
        video: streams.find((stream) => stream.kind === "video"),
        sounds: streams.filter((stream) => stream.kind === "audio"),
        chapters: chapters.map(({ start_time, end_time, tags }) => {
            return { start: Number(start_time) - start, end: Number(end_time) - start, title: tags?.title };
        }),
        tags: (isOgg ? streams[0].tags : format.tags) ?? {},
        tagsAt: isOgg ? "s:0" : "g",
    };
}

/** How long a file is that doesn't say it itself, as when a browser has recorded it. All of it has to be read for that. */
async function measured(file: Item): Promise<number> {
    let length = 0;
    const args = ["-i", file.path, "-map", "0:v?", "-map", "0:a?", "-c", "copy", "-f", "null"];
    await make("-", { args }, async (seconds) => {
        length = seconds;
    });
    return length;
}

function streamOf(told: ToldStream, format: string): Stream {
    const { index, codec_type, codec_name = "", codec_tag_string = "", bit_rate, disposition, tags = {} } = told;
    const bitsPerSecond = Number(bit_rate ?? tags.BPS) || undefined;
    const seconds = Number(told.duration) || secondsOf(tags.DURATION);
    const basics = { index, codec: codec_name, setting: settingOf(told), bitsPerSecond, seconds, tags };
    switch (codec_type) {
        case "video":
            return disposition?.attached_pic ? { ...basics, kind: "cover" } : videoOf(told, basics, format);
        case "audio":
            return soundOf(told, basics);
        case "subtitle":
        case "attachment":
            return { ...basics, kind: codec_type };
        default:
            // What cameras write besides, ffmpeg only knows by the four letters that stand before it in the file.
            return {
                ...basics,
                codec: codec_name === "bin_data" ? codec_tag_string : codec_name || codec_tag_string,
                kind: "data",
            };
    }
}

/** The seconds that "00:01:02.500000000" stands for, as an MKV writes it. */
function secondsOf(clock = ""): number | undefined {
    return clock.split(":").reduce((all, part) => all * 60 + Number(part), 0) || undefined;
}

function settingOf(told: ToldStream): string {
    const { index, codec_name, extradata_hash, time_base } = told;
    const { width, height, pix_fmt, sample_rate, channels } = told;
    const picture = [width, height, turnOf(told), pix_fmt];
    return [index, codec_name, extradata_hash, time_base, ...picture, sample_rate, channels].join(" ");
}

function turnOf({ side_data_list = [] }: ToldStream): number {
    return side_data_list.find(({ rotation }) => rotation !== undefined)?.rotation ?? 0;
}

function videoOf(told: ToldStream, basics: Basics, format: string): Video {
    const { width = 0, height = 0, pix_fmt = "", color_transfer = "", field_order = "" } = told;
    const { sample_aspect_ratio, avg_frame_rate, r_frame_rate } = told;
    // The first is far too high for an AVI with empty pictures in it, and the second for one that changes its pace.
    const rates = [partOf(avg_frame_rate, "/"), partOf(r_frame_rate, "/")].filter((rate) => rate > 0);
    // Pixels are wider than high on DVDs and with some cameras.
    const seen = [Math.round(width * (partOf(sample_aspect_ratio, ":") || 1)), height];
    if (turnOf(told) % 180 !== 0) seen.reverse();
    return {
        ...basics,
        kind: "video",
        width: seen[0],
        height: seen[1],
        framesPerSecond: rates.length > 0 ? Math.min(...rates) : 0,
        bits: Number(/p0?(9|1\d)(le|be)$/.exec(pix_fmt)?.[1] ?? 8),
        hdr: HDR[color_transfer],
        isInterlaced: /^[tb][tb]$/.test(field_order),
        // An AVI only has the order in which they are read. That isn't the one in which they are seen.
        isTimed: format !== "avi" || basics.codec !== "h264",
    };
}

function soundOf(told: ToldStream, basics: Basics): Sound {
    return {
        ...basics,
        kind: "audio",
        channels: told.channels ?? 0,
        layout: told.channel_layout,
        samplesPerSecond: Number(told.sample_rate) || 0,
        bits: Number(told.bits_per_raw_sample) || told.bits_per_sample || 0,
    };
}

/** The number that "30000/1001" or "4:3" is. It is 0 for "0/0", which stands for nothing. */
function partOf(text: string | undefined, sign: string): number {
    const [over, under] = (text ?? "").split(sign).map(Number);
    return over / under || 0;
}
