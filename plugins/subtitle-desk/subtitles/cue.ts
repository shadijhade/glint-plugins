// What subtitles are, in whatever format they come.

export type Format = "srt" | "vtt" | "ass";

/** One text that is shown for a while. */
export interface Cue {
    /** When it comes and when it goes, in milliseconds. */
    readonly start: number;
    readonly end: number;
    /** Its text with the signs of its format. */
    readonly text: string;
    /** What stands before it in the file and is no subtitle, such as a note. It is kept as it is. */
    readonly lead?: string;
    /** The name that WebVTT can give it. */
    readonly name?: string;
    /** What stands behind its times in SRT and WebVTT, such as its place. */
    readonly settings?: string;
    /** All that a line of ASS has, by the file's columns. */
    readonly fields?: readonly string[];
}

/** All of a file. */
export interface Subtitles {
    readonly format: Format;
    /** What stands before the subtitles and after them. */
    readonly head: string;
    readonly tail: string;
    readonly cues: readonly Cue[];
    /** The names of the columns, in ASS. */
    readonly columns?: readonly string[];
}
