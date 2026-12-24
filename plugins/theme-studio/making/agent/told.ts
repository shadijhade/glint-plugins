// The options of a theme in few words, as the tools tell them: made of what the Studio knows, so that none is missing.

import { type Option, OPTIONS } from "../options.ts";
import type { Part } from "../theme.ts";
import { BAR_PARTS, BESIDE } from "./values.ts";

/** What an option can be, which is of another kind than a word, a number, or yes and no. */
const OTHERWISE: Readonly<Record<string, string>> = {
    folderSign: 'a motif such as "own:moon", "words:Hello" or an emoji, or ""',
    emblem: 'a motif such as "own:moon" or an emoji, or ""',
    barHides: `a list of ${BAR_PARTS.join(", ")}`,
};

/** What an option can be: its words with | between them, and the usual one first. */
export function valuesOf(key: string, { of, usual, isLevel }: Option = OPTIONS[key]): string {
    if (OTHERWISE[key]) return OTHERWISE[key];
    if (isLevel) return `0-100 (${usual})`;
    if (!of) return `true|false (${usual})`;
    return `${of.join("|")} (${usual || (key === "tabMarks" ? "as marks" : "as corners")})`;
}

/** All options of some parts of a theme, by their keys. */
export const keysOf = (...parts: readonly Part[]): string[] =>
    Object.keys(OPTIONS).filter((key) => parts.includes(OPTIONS[key].part));

/** All options in one line for each part, for who writes a change. */
export function allOptions(): string {
    const lines = (["background", "shapes", "files", "bars"] as const).map((part) => {
        return keysOf(part)
            .map((key) => `${key}: ${valuesOf(key)}`)
            .join("; ");
    });
    const beside = Object.entries(BESIDE).map(
        ([key, of]) => `${key}: ${of === "font" ? "a font's name" : of === "flag" ? "true|false" : of.join("|")}`,
    );
    return [...lines, beside.join("; ")].join(".\n");
}
