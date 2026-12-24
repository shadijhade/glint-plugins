// Whether what an agent writes for an option is something that Glint knows, and where it isn't, what is nearest to it.
// What is only written in another way is taken as it is meant.

import { hexOf, isColor } from "../color.ts";
import { type Option, OPTIONS } from "../options.ts";
import { FILLS, PLAIN } from "../theme.ts";

/** What a value is taken as, or why it isn't. */
export type Read = { readonly value: unknown; readonly note?: string } | { readonly why: string };

/** The signs that a drawing can be named by: `own:moon`. */
export const OWN = "own:";

/** The options that stand beside a theme's style, and what each can be. */
export const BESIDE: Readonly<Record<string, readonly string[] | "font" | "flag">> = {
    backdrop: ["mica", "solid"],
    font: "font",
    headFont: "font",
    codeFont: "font",
    textWeight: ["regular", "semibold", "bold"],
    stripes: "flag",
};

/** What the toolbar can be without. */
export const BAR_PARTS = ["new", "paste", "tools", "views", "disk", "palette", "switches"];

/** The colors of a side. */
export const COLORS: readonly string[] = [...FILLS, ...PLAIN];

/** The options that a side can have for itself alone. */
export const OF_SIDES = Object.keys(OPTIONS).filter((key) => OPTIONS[key].hasSides);

/** The longest name of a font, and the longest words that are drawn. */
const [LONGEST_FONT, LONGEST_WORDS] = [64, 40];

/** How many letters have to be changed to come from one word to another. */
function apart(one: string, other: string): number {
    let row = Array.from({ length: other.length + 1 }, (_, at) => at);
    for (const [at, letter] of [...one].entries()) {
        const next = [at + 1];
        for (const [to, wanted] of [...other].entries()) {
            next.push(Math.min(next[to] + 1, row[to + 1] + 1, row[to] + (letter === wanted ? 0 : 1)));
        }
        row = next;
    }
    return row[other.length];
}

/** Two words as they are compared: only their letters and digits, in small ones. */
const bare = (word: string): string => word.toLowerCase().replace(/[^a-z\d]/g, "");

/** The one of `all` that is most like `word`, if one is. */
export function nearest(word: string, all: readonly string[]): string | undefined {
    const said = bare(word);
    const ways = all.map((one) => {
        const other = bare(one);
        const isIn = said.length > 2 && other.length > 2 && (said.includes(other) || other.includes(said));
        return {
            one,
            far: said === other ? 0 : isIn ? 0.2 : apart(said, other) / Math.max(said.length, other.length, 1),
        };
    });
    const [best] = ways.sort((one, other) => one.far - other.far);
    return best && best.far <= 0.5 ? best.one : undefined;
}

const quoted = (value: unknown): string => {
    const text = JSON.stringify(value) ?? "nothing";
    return text.length > 60 ? `${text.slice(0, 57)}…` : text;
};

/** One of a few words. */
function oneOf(value: unknown, of: readonly string[]): Read {
    if (of.includes(String(value))) return { value };
    const near = nearest(String(value), of);
    if (near && bare(near) === bare(String(value))) return { value: near };
    return { why: `${quoted(value)} isn't one of ${of.join(", ")}${near ? `. The nearest is "${near}"` : ""}` };
}

function flag(value: unknown): Read {
    if (typeof value === "boolean") return { value };
    if (value === "true" || value === "false") return { value: value === "true" };
    return { why: `${quoted(value)} is neither true nor false` };
}

function level(value: unknown): Read {
    const number = typeof value === "string" && value.trim() ? Number(value) : value;
    if (typeof number !== "number" || Number.isNaN(number))
        return { why: `${quoted(value)} is no number from 0 to 100` };
    const held = Math.round(Math.min(100, Math.max(0, number)));
    return held === number ? { value: held } : { value: held, note: `it goes from 0 to 100, so it is ${held}` };
}

/** One color, however it is written that Glint doesn't read: `#abc`, `#aabbccff`, `rgb(1, 2, 3)`. */
function colorOf(value: string): string | undefined {
    const said = value.trim().toLowerCase();
    const isRead: boolean = isColor(said);
    if (isRead) return said;
    if (/^#[\da-f]{3,4}$/.test(said)) return `#${[...said.slice(1, 4)].map((digit) => digit + digit).join("")}`;
    if (/^#[\da-f]{8}$/.test(said)) return said.slice(0, 7);
    if (said === "white") return "#ffffff";
    if (said === "black") return "#000000";
    const parts = /^rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})\b/.exec(said)?.slice(1).map(Number);
    return parts && hexOf([parts[0] / 255, parts[1] / 255, parts[2] / 255]);
}

/** What the color `key` of a side is told to be: one, or for a ground two and the way from one to the other. */
export function readFill(key: string, value: unknown): Read {
    const [, from, to, way] =
        /^\s*(.+?)(?:\s+to\s+(.+?)(?:\s+at\s+(-?\d+)\s*(?:deg|°)?)?)?\s*$/i.exec(String(value)) ?? [];
    const colors = [from, to].filter(Boolean).map(colorOf);
    if (typeof value !== "string" || colors.length === 0 || colors.includes(undefined)) {
        const two = (FILLS as readonly string[]).includes(key) ? ', or "#1b2430 to #402040 at 90" for two' : "";
        return { why: `${quoted(value)} is no color. Write it as "#1b2430"${two}` };
    }
    if (colors.length === 1) return { value: colors[0] };
    if ((PLAIN as readonly string[]).includes(key)) {
        return { value: colors[0], note: `it can only be one color, so it is ${colors[0]}` };
    }
    return { value: `${colors[0]} to ${colors[1]}${way ? ` at ${((Number(way) % 360) + 360) % 360}` : ""}` };
}

/** A font by its name. Whether it is on the PC nobody can say here. */
function font(value: unknown): Read {
    if (typeof value !== "string" || !value.trim()) return { why: `${quoted(value)} is no name of a font` };
    // A list, as style sheets have it: Glint takes the first, and its own where that isn't there.
    const [first] = value.split(",").map((name) => name.trim().replace(/^["']|["']$/g, ""));
    if (first.length > LONGEST_FONT) return { why: "that name is too long for a font" };
    return first === value ? { value } : { value: first, note: `it is one font, so it is "${first}"` };
}

/** What is drawn at a sticker, or as a mark: a sign, an emoji, words, or a drawing. */
export function motif(value: unknown, drawings: readonly string[]): Read {
    if (typeof value !== "string" || !value.trim()) {
        return {
            why: `${quoted(value)} is nothing to draw. Write "own:moon", "words:Hello", an emoji or a sign's name`,
        };
    }
    if (value.startsWith("words:")) {
        const words = [...value.slice("words:".length)];
        if (words.length <= LONGEST_WORDS) return { value };
        return { why: `there are ${words.length} letters in it, and there can be ${LONGEST_WORDS}` };
    }
    if (value.startsWith(OWN)) {
        const name = value.slice(OWN.length);
        if (drawings.includes(name)) return { value };
        const near = nearest(name, drawings);
        const instead = near ? `. The nearest is "${OWN}${near}"` : "";
        return { why: `there is no drawing "${name}" yet: make it with \`draw\` first${instead}` };
    }
    // Somebody who writes the name alone of a drawing that is there means that.
    if (drawings.includes(value)) return { value: OWN + value };
    // A sign has a name in small letters, and an emoji has no letters at all.
    if (/^(?:art:)?[a-z][a-z\d-]*$/.test(value) || !/[\p{L}\s]/u.test(value)) return { value };
    return { why: `${quoted(value)} is no sign. For words, write "words:${value.slice(0, 20)}"` };
}

/** What `option` is told to be, by its `key` in a theme's style. */
function choice(key: string, option: Option, value: unknown, drawings: readonly string[]): Read {
    if (option.isLevel) return level(value);
    if (!option.of) return flag(value);
    if (key === "emblem" || key === "folderSign") return motif(value, drawings);
    if (key !== "barHides") return oneOf(value, option.of);
    const parts = (Array.isArray(value) ? value : String(value).split(/[\s,]+/)).map((part) => oneOf(part, BAR_PARTS));
    const wrong = parts.find((part) => "why" in part);
    return wrong ?? { value: parts.map((part) => ("value" in part ? part.value : "")) };
}

/** What the option `key` is told to be. `drawings` are the names of the drawings that the theme has. */
export function read(key: string, value: unknown, drawings: readonly string[]): Read {
    const beside = BESIDE[key];
    if (beside === "font") return font(value);
    if (beside === "flag") return flag(value);
    if (beside) return oneOf(value, beside);
    return choice(key, OPTIONS[key], value, drawings);
}
