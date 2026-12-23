// What the tests of Media Desk share: Glint with made-up videos, and an ffmpeg that only notes what it is told.

import { startGlint, type Glint, type Page } from "glint/test";
import plugin from "../main.ts";
import manifest from "../plugin.json" with { type: "json" };

/** Streams as ffprobe tells of them. */
export const PICTURE = {
    codec_type: "video",
    codec_name: "h264",
    width: 1920,
    height: 1080,
    pix_fmt: "yuv420p",
    avg_frame_rate: "30/1",
};
export const SOUND = {
    codec_type: "audio",
    codec_name: "aac",
    channels: 2,
    sample_rate: "48000",
    bit_rate: "192000",
};

interface About {
    seconds?: number;
    /** What its clock says when it begins. */
    start?: number;
    format?: string;
    tags?: Record<string, string>;
    chapters?: readonly { from: number; to: number; title: string }[];
}

/** A made-up video or sound file. What stands in it is what ffprobe says of it. */
export function film(streams: readonly object[], about: About = {}): string {
    const { seconds = 60, start = 0, format = "mov,mp4,m4a,3gp,3g2,mj2", tags = {}, chapters = [] } = about;
    return JSON.stringify({
        streams: streams.map((stream, index) => ({ index, ...stream })),
        chapters: chapters.map(({ from, to, title }) => ({
            start_time: `${from + start}`,
            end_time: `${to + start}`,
            tags: { title },
        })),
        format: { format_name: format, duration: `${seconds}`, start_time: `${start}`, tags },
    });
}

/** One time that ffmpeg was to write a file. */
export interface Asked {
    args: string[];
    input?: string;
}

/** What comes of it: how large and how long the new file is, what ffmpeg says besides, and whether it fails. */
interface Came {
    bytes?: number;
    seconds?: number;
    errors?: string;
    code?: number;
}

type Options = Omit<Parameters<typeof startGlint>[0], "plugin" | "manifest" | "programs"> & {
    /** What ffmpeg makes, or what it says of a sound that it measures. Without this, all goes well. */
    makes?(asked: Asked): Came | Promise<Came>;
    /** The encoders that work on this PC. */
    encoders?: readonly string[];
    /** The seconds at which videos have a key frame. Without an index, ffprobe begins to read somewhere near. */
    keys?: readonly number[];
    hasIndex?: boolean;
};

/** Glint with Media Desk, and all that ffmpeg was asked to write. */
export async function openDesk(options: Options): Promise<{ glint: Glint; asked: Asked[] }> {
    const {
        makes = (): Came => ({}),
        encoders = ["libx264", "libx265"],
        keys = [0],
        hasIndex = true,
        ...others
    } = options;
    const asked: Asked[] = [];
    const glint = await startGlint({
        plugin,
        manifest,
        ...others,
        programs: {
            ffprobe(args, { read }) {
                if (args.includes("-version")) return "ffprobe version 9.0";
                const text = new TextDecoder().decode(read(args[args.length - 1])).trimEnd();
                if (!text.startsWith("{")) return { errors: "Invalid data found when processing input", code: 1 };
                if (args.includes("-read_intervals")) return packets(args, text, keys, hasIndex);
                return { text, errors: JSON.parse(text).warning };
            },
            async ffmpeg(args, { input, read, write }) {
                if (args.includes("-version")) return "ffmpeg version 9.0";
                if (args.includes("lavfi")) return { code: encoders.some((name) => args.includes(name)) ? 0 : 1 };
                const path = args[args.length - 1];
                // With "-", it writes no file.
                if (path !== "-") asked.push({ args, input });
                const { bytes = 1_000, seconds = 86_400, errors, code = 0 } = await makes({ args, input });
                if (path.includes("\\")) {
                    const { streams } = JSON.parse(new TextDecoder().decode(read(pathsIn(args)[0])));
                    write(path, film(streams, { seconds }));
                }
                const text = `out_time_us=${seconds * 1e6}\nspeed=30x\ntotal_size=${bytes}\nprogress=end\n`;
                return { text, errors, code };
            },
        },
    });
    return { glint, asked };
}

/** The pictures of a video that ffprobe lists from a moment on, one for each second. An index leads to the key before. */
function packets(args: readonly string[], video: string, keys: readonly number[], hasIndex: boolean): string {
    const { streams, format } = JSON.parse(video);
    if (streams[valueOf(args, "-select_streams")].codec_type !== "video") return "";
    const start = Number(format.start_time);
    const [first, last] = valueOf(args, "-read_intervals").split("%");
    // Now and then, ffprobe says nothing at all when it isn't told where to end.
    if (!last) return "";
    const from = Math.max(0, Number(first) - start);
    const begin = hasIndex ? (keys.findLast((key) => key <= from) ?? 0) : Math.floor(from);
    const lines = Array.from({ length: 60 - begin }, (_, number) => {
        const second = begin + number;
        // An AVI only says when a picture is to be read, and not when it is to be seen.
        const shown = format.format_name === "avi" ? "N/A" : second + start;
        return `${shown},${second + start},${keys.includes(second) ? "K__" : "___"}`;
    });
    return lines.join("\n");
}

/** The files that ffmpeg is told to read. */
export function pathsIn(args: readonly string[]): string[] {
    return args.filter((arg, at) => args[at - 1] === "-i" && arg.includes(":\\"));
}

/** What stands behind the first option of this `name`, and behind all that begin so. */
export function valueOf(args: readonly string[], name: string): string {
    return args.includes(name) ? args[args.indexOf(name) + 1] : "";
}
export function valuesOf(args: readonly string[], beginning: string): string[] {
    return args.filter((_, at) => args[at - 1]?.startsWith(beginning));
}

/** What is put into a new file: "0:1 copy" is the second stream of the first file, as it is. */
export function streamsIn({ args }: Asked): string[] {
    const streams: string[] = [];
    for (const [at, arg] of args.entries()) {
        if (arg === "-map") streams.push(args[at + 1]);
        if (arg.startsWith("-c:")) streams.push(`${streams.pop()} ${args[at + 1]}`);
    }
    return streams;
}

/** The files on a page with something wrong: "a.mp4: It is broken". */
export function wrongOn({ blocks }: Page): string[] {
    const table = blocks.find(({ table }) => table?.columns[1]?.title === "What is wrong")?.table;
    return (table?.rows ?? []).map(([file, reason]: [{ file: string }, string]) => `${file.file}: ${reason}`);
}

/** Waits until something `is` so, but no longer than some seconds. */
export async function until(is: () => boolean): Promise<void> {
    for (let turn = 0; !is(); turn += 1) {
        if (turn === 1_000) throw new Error(`It never came to this: ${is}`);
        await new Promise((done) => setTimeout(done, 2));
    }
}
