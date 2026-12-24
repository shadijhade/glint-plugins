// Bold, italic and underlined in a text, out of the signs of one format and into those of another. All other signs, as
// for colors and places, are left out.

import type { Format } from "./cue.ts";

const STYLES = ["b", "i", "u"] as const;
type Style = (typeof STYLES)[number];

/** A part of a text that looks the same from its beginning to its end. */
interface Run {
    text: string;
    styles: ReadonlySet<Style>;
}

/** What WebVTT writes with a name. Those that nobody sees are written here by their numbers. */
const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", nbsp: "\u00a0", lrm: "\u200e", rlm: "\u200f" };

/** What are signs in a text, and not to be read. An SRT can have those of ASS too, for its place. */
const SIGNS = {
    srt: /(<\/?[a-z][^<>]*>|\{\\[^}]*\})/i,
    vtt: /(<[^<>]*>)/,
    ass: /(\{[^}]*\})/,
};

const styleOf = (name: string): Style | undefined => STYLES.find((style) => style === name.toLowerCase());

/** The parts of a `text` in a format. */
function runsOf(text: string, format: Format): Run[] {
    const runs: Run[] = [];
    const styles = new Set<Style>();
    let isDrawing = false;
    // `split` gives what stands between the signs, and every second one is a sign.
    for (const [at, part] of text.split(SIGNS[format]).entries()) {
        const isSign = at % 2 === 1;
        if (!isSign) {
            if (part && !isDrawing) runs.push({ text: readable(part, format), styles: new Set(styles) });
        } else if (format === "ass") {
            turnByAss(part, styles);
            // After {\p1} come the lines of a drawing, up to {\p0}.
            const [, scale] = /\\p(\d+)/.exec(part) ?? [];
            if (scale) isDrawing = Number(scale) > 0;
        } else {
            const [, closes, name] = /^<(\/?)([a-z]+)\b/i.exec(part) ?? [];
            const style = name && styleOf(name);
            if (style && closes) styles.delete(style);
            else if (style) styles.add(style);
        }
    }
    return runs;
}

/** Turns the styles on or off that a sign such as `{\i1\b0}` names. */
function turnByAss(sign: string, styles: Set<Style>) {
    for (const [, name, value] of sign.matchAll(/\\([biur])(\d*)(?=[\\}])/g)) {
        const style = styleOf(name);
        if (!style) styles.clear();
        // Bold can also be a weight, and 700 is that of bold letters.
        else if (value === "1" || Number(value) >= 600) styles.add(style);
        else styles.delete(style);
    }
}

function readable(text: string, format: Format): string {
    if (format === "ass") return text.replace(/\\N|\\n/g, "\n").replaceAll("\\h", "\u00a0");
    if (format === "vtt") return text.replace(/&(amp|lt|gt|nbsp|lrm|rlm);/g, (_, name: string) => NAMED[name]);
    return text;
}

/** The `text` without any signs, as somebody reads it. */
export function plain(text: string, format: Format): string {
    return runsOf(text, format)
        .map((run) => run.text)
        .join("");
}

/** The `text` of one format with the signs of another. */
export function translated(text: string, from: Format, to: Format): string {
    const runs = runsOf(text, from);
    const whole = to === "ass" ? asAss(runs) : runs.map((run) => asTags(run, to)).join("");
    // An empty line would end the subtitle.
    return whole.replace(/\n\s*\n/g, "\n").trim();
}

function asAss(runs: readonly Run[]): string {
    let before: ReadonlySet<Style> = new Set();
    const parts = runs.map(({ text, styles }) => {
        const turns = STYLES.filter((style) => styles.has(style) !== before.has(style));
        before = styles;
        const signs = turns.map((style) => `\\${style}${styles.has(style) ? 1 : 0}`).join("");
        // ASS has no way to write a brace that is one.
        const own = text.replaceAll("{", "(").replaceAll("}", ")").replace(/\n(\s*\n)*/g, "\\N");
        return `${signs && `{${signs}}`}${own.replaceAll("\u00a0", "\\h")}`;
    });
    return parts.join("");
}

function asTags({ text, styles }: Run, to: Format): string {
    const own = to === "vtt" ? text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;") : text;
    return [...styles].reduceRight((inner, style) => `<${style}>${inner}</${style}>`, own);
}
