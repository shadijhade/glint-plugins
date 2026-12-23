// What can be done with the sound of a video while its picture stays as it is.

import type { Clip, Sound, Stream } from "../ffmpeg/clip.ts";
import { containerOf, fits, streamArgs } from "../ffmpeg/containers.ts";
import { optionArgs, type Command } from "../ffmpeg/run.ts";
import { soundOptions } from "../ffmpeg/sounds.ts";

/** The types of files that have a sound of these codecs alone. An MKA takes all others. */
const TYPES = new Map(
    Object.entries({
        aac: "m4a",
        alac: "m4a",
        mp3: "mp3",
        opus: "opus",
        vorbis: "ogg",
        flac: "flac",
        ac3: "ac3",
        eac3: "eac3",
        dts: "dts",
    }),
);

/** The type of file that takes a sound as it is. */
export function typeFor({ codec }: Sound): string {
    return codec.startsWith("pcm_") ? "wav" : (TYPES.get(codec) ?? "mka");
}

/** Takes one sound out of a clip, into a file of this `type`. It is copied if that can have it as it is. */
export function takenOut({ file }: Clip, sound: Sound, type: string): Command {
    const to = containerOf(type);
    const options = fits(sound, to) ? { c: "copy" } : soundOptions(to.sound[1], sound, "high");
    return { args: ["-i", file.path, "-map", `0:${sound.index}`, ...optionArgs(options, "a:0"), ...(to.args ?? [])] };
}

/** Copies all of a clip but its sounds. */
export function silenced(clip: Clip): Command {
    return { args: ["-i", clip.file.path, ...copiesOf(clip, (kind) => kind !== "audio")] };
}

/** The arguments that copy the streams of some kinds. */
function copiesOf(clip: Clip, isCopied: (kind: Stream["kind"]) => boolean): string[] {
    const streams = clip.streams.filter(({ kind }) => isCopied(kind));
    return streamArgs({ ...clip, streams }, containerOf(clip.file.type));
}

/** How another sound is put into a video. */
export interface Dubbing {
    /** Whether the video's own sound can still be heard. */
    isMixed: boolean;
    /** How loud the other one is, where 1 is as it was. */
    volume: number;
    /** Whether it begins again when it ends before the video does. */
    isRepeated: boolean;
}

/** Puts the sound of the clip `other` into a `clip`, which stays as long as it is. */
export function dubbed(clip: Clip, other: Clip, { isMixed, volume, isRepeated }: Dubbing): Command {
    const [own] = clip.sounds;
    const [added] = other.sounds;
    const to = containerOf(clip.file.type);
    const one = `[1:${added.index}]volume=${volume}`;
    // The sum of two sounds can be too loud for the file. The last filter holds that down.
    const both = `[0:${own?.index}]apad[own];${one},apad[other];[own][other]amix=normalize=0,alimiter=level=0`;
    const inputs = ["-i", clip.file.path, "-stream_loop", isRepeated ? "-1" : "0", "-i", other.file.path];
    const options = soundOptions(to.sound[1], { ...added, channels: 2 }, "high");
    const sound = ["-map", "[sound]", ...optionArgs({ ar: 48_000, ac: 2, ...options }, "a:0")];
    return {
        args: [
            ...inputs,
            "-filter_complex",
            `${isMixed && own ? both : one}[sound]`,
            ...copiesOf(clip, (kind) => kind !== "audio" && kind !== "attachment"),
            ...sound,
            // ffmpeg can't write a sound behind the fonts for subtitles.
            ...copiesOf(clip, (kind) => kind === "attachment"),
            "-t",
            `${clip.seconds}`,
        ],
    };
}

/** Lets the sounds of a clip begin so many seconds later, or earlier if there are less than none. */
export function shifted(clip: Clip, later: number): Command {
    const { path, type } = clip.file;
    const to = containerOf(type);
    if (type === "avi") {
        // An AVI can't say that its sound begins later. Silence before it does the same.
        const filter = later > 0 ? `adelay=${later * 1_000}:all=1` : `atrim=start=${-later},asetpts=PTS-STARTPTS`;
        const sound = (sound: Sound) => ({ filter, ...soundOptions(to.sound[1], sound, "high") });
        return { args: ["-i", path, ...streamArgs(clip, to, { sound })] };
    }
    const moved = later > 0 ? ["-itsoffset", `${later}`, "-i", path] : ["-ss", `${-later}`, "-i", path];
    const streams = streamArgs(clip, to, {
        sound: () => ({ c: "copy", copypriorss: 0 }),
        from: ({ kind }) => (kind === "audio" ? 1 : 0),
    });
    return { args: ["-i", path, ...moved, ...streams] };
}
