// The words of the plugin.

import { words } from "glint";
import { de } from "./words/de.ts";

/** The sentences that are another for one than for many. */
const en = {
    "{n} subtitles": { one: "{n} subtitle", other: "{n} subtitles" },
    "Move {n} subtitles": { one: "Move {n} subtitle", other: "Move {n} subtitles" },
    "{n} have a problem": { one: "{n} has a problem", other: "{n} have a problem" },
    "{n} overlaps are put right": { one: "{n} overlap is put right", other: "{n} overlaps are put right" },
    "{n} begin together with another and stay as they are": {
        one: "{n} begins together with another and stays as it is",
        other: "{n} begin together with another and stay as they are",
    },
    "Convert {n} files": { one: "Convert {n} file", other: "Convert {n} files" },
    "{n} files are written": { one: "{n} file is written", other: "{n} files are written" },
    "{n} files have this format already": {
        one: "{n} file has this format already",
        other: "{n} files have this format already",
    },
};

/** Says the plugin's sentences in the person's language. */
export const say = words({ en, de });
