// From the bytes of a file to its subtitles, and back to a text.

import type { Item } from "glint";
import { say } from "../words.ts";
import type { Subtitles } from "./cue.ts";
import { formatOf, readSubtitles, writeSubtitles } from "./formats.ts";

/** No subtitles are as large as this, but an ASS file with fonts in it can have some MB. */
const MOST_BYTES = 32 << 20;

/** The letters that a file is taken to have when nothing in it says which. */
export const USUAL = "windows-1252";

export interface Opened {
    subtitles: Subtitles;
    /** Whether nothing in the file says which letters it has. */
    isGuessed: boolean;
    /** Whether it is written with the mark that a text in UTF-8 can begin with. */
    isMarked: boolean;
    /** What ends its lines. */
    newline: string;
}

/** Reads an `item`. When it isn't in Unicode, it has these `letters`. */
export async function openSubtitles(item: Item, letters = USUAL): Promise<Opened> {
    if (item.size > MOST_BYTES) throw new Error(say("It is too large for subtitles"));
    const { text, isGuessed, isMarked } = decoded(await item.bytes(), letters);
    if (text.includes("\0")) throw new Error(say("There is no text in it"));
    const newline = /\r?\n/.exec(text)?.[0] ?? "\r\n";
    const subtitles = readSubtitles(text.replace(/\r\n?/g, "\n"), formatOf(item.type));
    return { subtitles, isGuessed, isMarked, newline };
}

function decoded(bytes: Uint8Array, letters: string): { text: string; isGuessed: boolean; isMarked: boolean } {
    const [first, second, third] = bytes;
    const as = (encoding: string, fatal = false) => new TextDecoder(encoding, { fatal }).decode(bytes);
    if (first === 0xff && second === 0xfe) return { text: as("utf-16le"), isGuessed: false, isMarked: true };
    if (first === 0xfe && second === 0xff) return { text: as("utf-16be"), isGuessed: false, isMarked: true };
    try {
        const isMarked = first === 0xef && second === 0xbb && third === 0xbf;
        return { text: as("utf-8", true), isGuessed: false, isMarked };
    } catch {
        // With the mark, old programs that would guess the letters know that it is in UTF-8 from then on.
        return { text: as(letters), isGuessed: true, isMarked: true };
    }
}

/** What goes into the file for these `subtitles`. */
export function textOf(subtitles: Subtitles, { newline, isMarked }: Pick<Opened, "newline" | "isMarked">): string {
    return `${isMarked ? "\ufeff" : ""}${writeSubtitles(subtitles).replaceAll("\n", newline)}`;
}
