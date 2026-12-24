// The colors of a terminal as other programs than Windows Terminal write them: Alacritty, Kitty, Ghostty, WezTerm, foot and
// iTerm. They come out as a scheme of Windows Terminal, which Glint makes a theme of.

import { hexOf } from "./color.ts";

/** Colors by what Windows Terminal calls them. */
type Scheme = Record<string, string>;

/** The colors that a terminal counts from 0 to 7. Those from 8 to 15 are the same, but brighter. */
const COLORS = ["black", "red", "green", "yellow", "blue", "purple", "cyan", "white"] as const;

const brightly = (name: string): string => `bright${name[0].toUpperCase()}${name.slice(1)}`;
const ALL: readonly string[] = [...COLORS, ...COLORS.map(brightly)];

/** What Glint can't make a theme without. */
const NEEDED = ["background", "foreground", "red", "yellow", "blue"];

/** The other colors, by each name that they have somewhere, in small letters alone. */
const OTHERS: Readonly<Record<string, string>> = {
    background: "background",
    bg: "background",
    foreground: "foreground",
    fg: "foreground",
    cursor: "cursorColor",
    cursorbg: "cursorColor",
    selection: "selectionBackground",
    selectionbg: "selectionBackground",
    selectionbackground: "selectionBackground",
};

/** A line that gives something a color: "color4 #89b4fa", "blue = '0x89b4fa'", "palette = 4=#89b4fa". */
const LINE = /^\W*([a-z][\w.-]*(?:\s*=\s*\d+)?)\s*[:=\s]\s*["']?(?:#|0x)?([\da-f]{6})\b/i;

/** A line that says what those below it are about: "[colors.bright]", or "bright:". */
const HEAD = /^\s*(?:\[([\w.-]+)\]|([\w-]+):)\s*$/;

/** Eight colors in a row: "ansi = ['#45475a', …]", and "brights" for those after them. */
const LIST = /\b(ansi|brights)\s*=\s*[[{]([^\]}]*)[\]}]/g;

/** A color of iTerm, and a part of one. */
const NAMED = /<key>([\w ]+) Color<\/key>\s*<dict>([^]*?)<\/dict>/g;
const PART = /<key>(Red|Green|Blue) Component<\/key>\s*<real>([\d.e-]+)<\/real>/g;

/** What the file calls the scheme. */
const NAME = /^\W*name\s*[:=]\s*["']?([^"'\r\n]+)/im;

/** The scheme in `text` as Windows Terminal writes it, or nothing if there is none. It is called `name` unless it says so. */
export function schemeIn(text: string, name: string): string | undefined {
    const found: Scheme = { ...inLines(text), ...inLists(text), ...inIterm(text) };
    if (!NEEDED.every((key) => found[key])) return undefined;
    return JSON.stringify({ name: NAME.exec(text)?.[1].trim() ?? name, ...found });
}

/** What the color is here that is called `key` there, among those that `head` stands over. */
function placeOf(key: string, head: string): string | undefined {
    const plain = key.toLowerCase().replace(/[^a-z\d]|color$/g, "");
    const [, numbered, number] = /^(color|ansi|palette|regular|bright)(\d+)$/.exec(plain) ?? [];
    if (number) return ALL[Number(number) + (numbered === "bright" ? COLORS.length : 0)];
    if (head === "selection") return plain === "background" ? "selectionBackground" : undefined;
    const color = COLORS.find((color) => color === (plain === "magenta" ? "purple" : plain));
    if (color) return head === "bright" ? brightly(color) : color;
    return OTHERS[plain];
}

function inLines(text: string): Scheme {
    const scheme: Scheme = {};
    let head = "";
    for (const line of text.split(/\r?\n/)) {
        const [, table, over] = HEAD.exec(line) ?? [];
        if (table ?? over) head = (table ?? over).toLowerCase().replace(/^colors(-dark)?\.?/, "");
        const [, key, digits] = LINE.exec(line) ?? [];
        const isScheme = ["", "primary", "normal", "bright", "cursor", "selection"].includes(head);
        const place = key && isScheme ? placeOf(key, head) : undefined;
        if (place) scheme[place] ??= `#${digits.toLowerCase()}`;
    }
    return scheme;
}

function inLists(text: string): Scheme {
    const colors = [...text.matchAll(LIST)].flatMap(([, which, list]) => {
        const all = [...list.matchAll(/#([\da-f]{6})\b/gi)].slice(0, COLORS.length);
        return all.map(([color], at) => [ALL[at + (which === "brights" ? COLORS.length : 0)], color.toLowerCase()]);
    });
    return Object.fromEntries(colors);
}

function inIterm(text: string): Scheme {
    const colors = [...text.matchAll(NAMED)].flatMap(([, key, parts]) => {
        const rgb = Object.fromEntries([...parts.matchAll(PART)].map(([, part, much]) => [part, Number(much)]));
        const place = placeOf(key, "");
        return place ? [[place, hexOf([rgb.Red ?? 0, rgb.Green ?? 0, rgb.Blue ?? 0])]] : [];
    });
    return Object.fromEntries(colors);
}
