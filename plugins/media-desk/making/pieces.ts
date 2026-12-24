// Puts pieces of videos or of sounds one after another as they are, without encoding them anew.

import type { Chapter, Clip, Stream } from "../ffmpeg/clip.ts";
import { streamArgs, type Container } from "../ffmpeg/containers.ts";
import type { Command, Options } from "../ffmpeg/run.ts";
import { soundOptions, takenAlong } from "../ffmpeg/sounds.ts";

/** A part of a clip, in seconds. */
export interface Piece {
    clip: Clip;
    from: number;
    to: number;
    /** When its first picture is to be seen, if ffmpeg has to begin to read before that. */
    at?: number;
}

/** A cover and fonts come from a second input, which is the whole file. Those of a part would move all else. */
export const extrasFromSecond = ({ kind }: Stream) => (kind === "cover" || kind === "attachment" ? 1 : 0);

/** Leaves out subtitles that began before a piece does. In some files they would move all else. */
export const NONE_FROM_BEFORE = { copypriorss: 0 };

/**
 * Leaves out what is older than what came before it, and what the first piece has from before it begins. Many files say
 * only every few seconds where a place in them is, and ffmpeg takes all from there on.
 */
function inOrder({ from, at = from }: Piece): Options {
    // What a file has before its own beginning belongs to it: a sound begins softly without that.
    const isEarly = from > 0 ? `lt((dts+d)*tb,${(at - from).toFixed(6)})+` : "";
    return { bsf: `noise=drop='if(${isEarly}ld(1)*lt(dts,ld(0)),1,0*st(0,dts)*st(1,1))'` };
}

/** Copies pieces into one file. All of their clips have to be made in the same way, as the first one is. */
export function copied(pieces: readonly Piece[], to: Container): Command {
    const [first] = pieces;
    const { clip } = first;
    const list = ["-f", "concat", "-safe", "0", "-protocol_whitelist", "file,pipe,fd", "-i", "pipe:0"];
    // The list has neither tags nor a cover nor chapters. The first two come from the file itself.
    const inputs = [...list, "-i", clip.file.path, ...chapterArgs(chaptersOf(pieces), 2)];
    const streams = streamArgs(clip, to, {
        sound: (sound) => {
            // A FLAC says at its beginning how long it is, and what the sum of all is. Both would be wrong for a piece.
            if (sound.codec === "flac") return soundOptions("flac", sound, "high");
            return { ...takenAlong(sound, clip.file.type), ...inOrder(first) };
        },
        subtitles: { ...NONE_FROM_BEFORE, ...inOrder(first) },
        from: extrasFromSecond,
    });
    // The list counts from 0 already. ffmpeg would count from the cover, which stands before a piece.
    const times = ["-copyts", "-avoid_negative_ts", "make_zero"];
    return { args: [...inputs, ...streams, ...tagArgs(pieces, 1), ...times], input: listOf(pieces) };
}

/** Takes the tags of the first clip along, which is the input with this `number`. Its title isn't that of several files. */
export function tagArgs([{ clip }, ...others]: readonly Piece[], number: number): string[] {
    const isOfSeveral = others.some((piece) => piece.clip.file !== clip.file);
    return ["-map_metadata", `${number}:${clip.tagsAt}`, ...(isOfSeveral ? ["-metadata", "title="] : [])];
}

/** Whether pieces of these clips can follow one another as they are. */
export function areAlike([first, ...others]: readonly Clip[]): boolean {
    const settingOf = ({ video, sounds }: Clip) => [video, ...sounds].map((stream) => stream?.setting).join("\n");
    return others.every((clip) => settingOf(clip) === settingOf(first));
}

/** The pieces as ffmpeg reads them, in the words of its `concat`. */
function listOf(pieces: readonly Piece[]): string {
    const lines = pieces.flatMap(({ clip, from, to }) => [
        `file '${clip.file.path.replaceAll("'", "'\\''")}'`,
        // Where a file begins and ends, ffmpeg knows better: to look for its beginning can lead behind that.
        from > 0 && `inpoint ${(from + clip.start).toFixed(6)}`,
        to < clip.seconds && `outpoint ${(to + clip.start).toFixed(6)}`,
    ]);
    return ["ffconcat version 1.0", ...lines.filter((line) => line !== false)].join("\n");
}

/** The chapters that are in the pieces, as they come when these stand one after another. */
export function chaptersOf(pieces: readonly Piece[]): Chapter[] {
    let begin = 0;
    return pieces.flatMap(({ clip, from, to }) => {
        const by = begin - from;
        begin += to - from;
        return clip.chapters
            .filter(({ start, end }) => start < to && end > from)
            .map(({ start, end, title }) => ({
                start: Math.max(start, from) + by,
                end: Math.min(end, to) + by,
                title,
            }));
    });
}

/** The arguments that give a file these chapters. They are the input with this `number`. */
export function chapterArgs(chapters: readonly Chapter[], number: number): string[] {
    if (chapters.length === 0 || areTooMany(chapters)) return ["-map_chapters", "-1"];
    return ["-f", "ffmetadata", "-i", `data:text/plain,${textOf(chapters)}`, "-map_chapters", `${number}`];
}

/** Whether ffmpeg can't be told of so many chapters. Windows gives a program 32,767 characters of arguments at most. */
export function areTooMany(chapters: readonly Chapter[]): boolean {
    return textOf(chapters).length > 25_000;
}

/** Chapters as ffmpeg reads them. */
function textOf(chapters: readonly Chapter[]): string {
    const texts = chapters.map(({ start, end, title = "" }) => {
        const times = [start, end].map((second) => Math.round(second * 1_000));
        return `[CHAPTER]\nTIMEBASE=1/1000\nSTART=${times[0]}\nEND=${times[1]}\ntitle=${title.replace(/[=;#\\\n]/g, "\\$&")}`;
    });
    return [";FFMETADATA1", ...texts].join("\n");
}
