// Runs ffmpeg and ffprobe, and says what went wrong with them in plain words.

import { Exited, Refused, run } from "glint";
import { say } from "../words.ts";

/** What ffmpeg gets each time: it asks nothing, writes how far it is, and says nothing else but what goes wrong. */
const ALWAYS = "-nostdin -hide_banner -loglevel error -y -progress pipe:1 -nostats".split(" ");

/** The AV1 encoder says much about itself, unless it is told not to. */
const QUIET = { SVT_LOG: "1" };

/** What ffmpeg is told of one stream, by the names of its options: `{ c: "libx264", crf: 23 }`. */
export type Options = Record<string, string | number>;

/** The arguments with these `options` for the stream of the new file that ffmpeg knows by such a `name` as "a:0". */
export function optionArgs(options: Options, name: string): string[] {
    return Object.entries(options).flatMap(([option, value]) => [`-${option}:${name}`, `${value}`]);
}

/** Hears how many seconds of a new file are done, and how many of them ffmpeg does in one second. */
export type Tell = (seconds: number, speed: number) => Promise<void>;

/** Which ffmpeg there is. */
export async function versionOfFfmpeg(): Promise<string> {
    const { text } = await run("ffmpeg", ["-version"]);
    return text.split(/\r?\n/, 1)[0];
}

/** Makes sure that ffmpeg is there. If it isn't, the person reads how to get it. */
export async function needFfmpeg(): Promise<void> {
    try {
        await versionOfFfmpeg();
        await run("ffprobe", ["-version"]);
    } catch (error) {
        if (!isExpected(error)) throw error;
        const how = say("This needs ffmpeg. Glint's Settings have it under Tools, with one click");
        throw new Error(how, { cause: error });
    }
}

/** What ffmpeg is to do: its arguments but for the file that it writes, and what it reads besides other files. */
export interface Command {
    args: readonly string[];
    input?: string;
}

/** Has ffmpeg write the file at `path`, and gives how many bytes it has. */
export async function make(path: string, { args, input }: Command, tell: Tell): Promise<number> {
    const now = new Map<string, string>();
    for await (const line of run("ffmpeg", [...ALWAYS, ...args, path], { input, env: QUIET }).lines()) {
        const [, name, value] = /^(\w+)= *(\S*)/.exec(line) ?? [];
        now.set(name, value);
        // Each time it says how far it is, this comes last.
        if (name !== "progress") continue;
        const seconds = Number(now.get("out_time_us")) / 1e6;
        if (seconds >= 0) await tell(seconds, parseFloat(now.get("speed") ?? ""));
    }
    return Number(now.get("total_size"));
}

/** What is wrong with a file that ffmpeg can't read, or that has no length. */
export const BROKEN = "It is broken, or only a part of it is there, as after a download that was cut off";

/** What ffmpeg says, and what that means. */
const FAULTS: readonly (readonly [said: RegExp, meant: string])[] = [
    [/No space left/, "There is no room left on the drive"],
    [/Invalid data found/, BROKEN],
    [/Permission denied/, "Windows doesn't let anybody open it"],
];

/** What went wrong with a file, in words for the person. Being stopped and faults in the code go on their way. */
export function reasonOf(error: unknown): string {
    if (error instanceof Exited) {
        const fault = FAULTS.find(([said]) => said.test(error.errors));
        return fault ? say(fault[1]) : say("ffmpeg can't do it: {why}", { why: firstLine(error.errors) });
    }
    if (isExpected(error)) return error.message;
    throw error;
}

function isExpected(error: unknown): error is Error {
    return error instanceof Refused || (error instanceof Error && error.name === "Error");
}

/** The first thing that went wrong, from which all else comes, without what says it: `[mp4 @ 0000020c5a533f40]`. */
function firstLine(errors: string): string {
    return errors
        .trim()
        .split(/\r?\n/, 1)[0]
        .replace(/^(\[[^\]]*\] *)+/, "");
}
