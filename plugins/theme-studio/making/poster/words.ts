// Words on a poster. A plugin can't measure letters, so it knows about how wide they are in the fonts of Windows.

import { filled, n } from "./look.ts";

/** How wide the letters from a to z and from A to Z are in most fonts, in hundredths of their size. */
const SMALL = [51, 56, 46, 56, 51, 32, 53, 56, 26, 26, 52, 26, 85, 56, 55, 56, 55, 38, 44, 34, 56, 50, 75, 49, 49, 47];
const LARGE = [66, 61, 63, 69, 58, 54, 69, 72, 30, 41, 64, 54, 85, 72, 73, 59, 73, 64, 54, 57, 70, 63, 93, 61, 59, 58];

/** How a font differs from most, where its size is 1. */
interface Measure {
    /** How much wider its letters are, and what each has besides. Where all are as wide as each other, that is all. */
    times: number;
    more: number;
    /** What each letter has more where the font is heavy, and where it is as black as it can be. */
    heavy?: number;
    black?: number;
    /** How much air there is before a letter that begins with a stem. */
    air: number;
    /** How high its large letters are. */
    high?: number;
}

/** The fonts of Windows that a theme is likely to name. A name that goes on after one of these is taken for it. */
const FONTS: Readonly<Record<string, Measure>> = {
    "Book Antiqua": { times: 1.08, more: -0.01, heavy: 0.03, air: 0.03 },
    "Comic Sans MS": { times: 1, more: 0.05, heavy: 0.01, air: 0.06 },
    "Franklin Gothic": { times: 0.96, more: 0, air: 0.07, high: 0.67 },
    "Ink Free": { times: 0.94, more: 0.06, air: 0.02 },
    "Lucida Sans": { times: 1.02, more: 0.03, air: 0.09 },
    "Palatino Linotype": { times: 1.08, more: -0.01, heavy: 0.03, air: 0.03 },
    "Segoe Print": { times: 1.08, more: 0.04, air: 0.07 },
    "Segoe Script": { times: 0.94, more: 0.17, air: 0.09 },
    "Segoe UI Variable": { times: 1.1, more: -0.05, heavy: 0.01, black: 0.03, air: 0.08 },
    "Segoe UI": { times: 1.06, more: -0.03, heavy: 0.02, black: 0.06, air: 0.08 },
    "Times New Roman": { times: 1.04, more: -0.02, heavy: 0.03, air: 0.02, high: 0.66 },
    "Trebuchet MS": { times: 0.76, more: 0.11, heavy: 0.03, air: 0.07 },
    Arial: { times: 1.14, more: -0.06, heavy: 0.03, black: 0.11, air: 0.07 },
    Bahnschrift: { times: 0.92, more: 0.04, air: 0.08 },
    Calibri: { times: 0.96, more: -0.02, heavy: 0.01, air: 0.07, high: 0.64 },
    Cambria: { times: 0.9, more: 0.04, heavy: 0.03, air: 0.05, high: 0.67 },
    Candara: { times: 1.02, more: -0.03, heavy: 0.01, air: 0.08, high: 0.64 },
    Cascadia: { times: 0, more: 0.58, air: 0.07 },
    Consolas: { times: 0, more: 0.55, air: 0.07, high: 0.64 },
    Constantia: { times: 1, more: 0.01, heavy: 0.04, air: 0.04, high: 0.68 },
    Corbel: { times: 0.98, more: -0.02, heavy: 0.02, air: 0.08, high: 0.65 },
    Gabriola: { times: 0.72, more: 0.01, air: 0.01, high: 0.56 },
    Georgia: { times: 1.08, more: -0.01, heavy: 0.08, air: 0.03 },
    Impact: { times: 0.8, more: 0.06, air: 0.04, high: 0.79 },
    Sitka: { times: 0.86, more: 0.01, heavy: 0.02, black: 0.04, air: 0.04, high: 0.64 },
    Tahoma: { times: 0.96, more: 0.01, heavy: 0.08, air: 0.07 },
    Verdana: { times: 1.06, more: 0.03, heavy: 0.07, air: 0.09 },
};
/** What any other font is taken for, and one whose letters are all as wide as each other. */
const OTHER: Measure = { times: 1.06, more: 0.02, heavy: 0.03, air: 0.04 };
const EVEN: Measure = { times: 0, more: 0.6, air: 0.07 };

function measureOf(font: string): Measure {
    const known = Object.keys(FONTS).find((name) => `${font} `.startsWith(`${name} `));
    return known ? FONTS[known] : /mono|code|console|courier/i.test(font) ? EVEN : OTHER;
}

/** The fonts whose letters hold on to each other. */
const JOINED = /script|print|gabriola|hand|brush/i;

/** The letters that are written from the right, and those of China, Japan and Korea, which are as wide as high. */
const FROM_RIGHT = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/;
const SQUARE = /[\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff]/;
/** Those that are small pictures, which are wider than all others. */
const PICTURE = /\p{Extended_Pictographic}/u;

/** How much air there is before `text` where its size is 1. Large words stand under small ones without it. */
export function airBefore(text: string, font = "Segoe UI"): number {
    if (SQUARE.test(text) || isFromRight(text)) return 0;
    const { air } = measureOf(font);
    return /^[BDEFHIKLMNPRUbhiklmnpru]/.test(text) ? air : /^[CGOQSacdegoqs]/.test(text) ? Math.min(air, 0.03) : 0;
}

/** Whether `text` is written from the right. */
export const isFromRight = (text: string): boolean => FROM_RIGHT.test(text);

/** About how wide `text` is where its size is 1. */
export function wideOf(text: string, font = "Segoe UI", weight = 400): number {
    const { times, more, heavy = 0, black = heavy } = measureOf(font);
    const each = more + (weight >= 800 || font.endsWith(" Black") ? black : weight >= 600 ? heavy : 0);
    return [...text].reduce((sum, letter) => {
        if (/[\p{M}\p{Cf}]/u.test(letter)) return sum;
        if (PICTURE.test(letter)) return sum + 1.38;
        return sum + (letter.codePointAt(0)! >= 0x2e80 ? 1 : usualWide(letter) * times + each);
    }, 0);
}

/** How wide a letter is in most fonts. */
function usualWide(letter: string): number {
    if (letter >= "a" && letter <= "z") return SMALL[letter.charCodeAt(0) - 97] / 100;
    if (letter >= "A" && letter <= "Z") return LARGE[letter.charCodeAt(0) - 65] / 100;
    return /[\s.,:;'!|()-]/.test(letter) ? 0.27 : /\p{Lu}/u.test(letter) ? 0.66 : 0.55;
}

/** `text` on so many lines, broken where they are as even as they can be. */
function broken(text: string, count: number, font: string | undefined, weight: number): string[] {
    const isSquare = SQUARE.test(text) && !text.includes(" ");
    const [words, between] = isSquare ? [[...text], ""] : [text.split(" "), " "];
    if (count === 1 || words.length < count) return [text];
    const ways = words.slice(1).map((_, at) => {
        const rest = broken(words.slice(at + 1).join(between), count - 1, font, weight);
        return [words.slice(0, at + 1).join(between), ...rest];
    });
    const widest = (lines: string[]) => Math.max(...lines.map((line) => wideOf(line, font, weight)));
    return ways.reduce((best, way) => (widest(way) < widest(best) ? way : best));
}

/** A text that is as large as there is room for. */
interface Fitted {
    lines: string[];
    size: number;
    /** How far its first line is under its top. */
    rise: number;
    /** How far each line is under the one before it. */
    step: number;
    /** How far the last line goes down. */
    drop: number;
}

/** How high letters are, and how far they go down where that can't be left out, where their size is 1. */
function heightOf(text: string, font = "Segoe UI"): [rise: number, drop: number] {
    if (SQUARE.test(text) || PICTURE.test(text)) return [0.86, PICTURE.test(text) ? 0.18 : 0.1];
    if (isFromRight(text)) return [0.76, 0.3];
    const { high = 0.71 } = measureOf(font);
    // A mark over a large letter stands above all others.
    const mark = /\p{Lu}[\u0300-\u030c]/u.test(text.normalize("NFD")) ? 0.26 : 0;
    // Where none of them goes up over the others, all are low.
    return [/^[acegm-su-z\s]+$/.test(text) ? high * 0.72 : high + mark, 0];
}

/** What a text has to fit into: how wide and how high that is, how large it is at most, and on how many lines. */
interface Frame {
    wide: number;
    high: number;
    most: number;
    lines: number;
    font?: string;
    weight?: number;
}

/** `text` as large as it can be in a frame. */
export function fitted(text: string, { font, weight = 400, wide, high, most, lines }: Frame): Fitted {
    const ways = Array.from({ length: lines }, (_, at) => broken(text, at + 1, font, weight));
    const [rise, drop] = heightOf(text, font);
    const step = Math.max(0.98, rise + drop + 0.06);
    const all = ways.map((lines): Fitted => {
        const widest = Math.max(...lines.map((line) => wideOf(line, font, weight)));
        const size = Math.min(most, wide / widest, high / (rise + drop + (lines.length - 1) * step));
        return { lines, size, rise: size * rise, step: size * step, drop: size * drop };
    });
    // On one line more it has to be well worth it.
    return all.reduce((best, one) => (one.size > best.size * 1.18 ? one : best));
}

/** `text` on as few lines as it can be, none wider than `wide`, and all of them about as long as each other. */
export function wrapped(text: string, size: number, wide: number, font?: string): string[] {
    // A word that is wider than a line, such as an address, goes on on the next one.
    const pieces = (word: string) => {
        const all = [""];
        for (const letter of word) {
            const longer = all[all.length - 1] + letter;
            if (longer !== letter && wideOf(longer, font) * size > wide) all.push(letter);
            else all[all.length - 1] = longer;
        }
        return all;
    };
    const [words, between] = SQUARE.test(text) ? [[...text], ""] : [text.split(/\s+/).flatMap(pieces), " "];
    const within = (most: number) =>
        words.reduce<string[]>((lines, word) => {
            const longer = `${lines.at(-1)}${between}${word}`;
            const isRoom = lines.length > 0 && wideOf(longer, font) * size <= most;
            return isRoom ? [...lines.slice(0, -1), longer] : [...lines, word];
        }, []);
    let best = within(wide);
    for (let most = wide * 0.96; most > wide * 0.5; most -= wide * 0.04) {
        const lines = within(most);
        if (lines.length > best.length) break;
        best = lines;
    }
    return best;
}

/** How words are written. */
interface Words {
    size: number;
    color?: string;
    /** What to paint them with, where that isn't one color. */
    paint?: string;
    font?: string;
    weight?: number;
    /** What of the words is at `x`: their left side, their middle or their right side. */
    at?: "left" | "middle" | "right";
}

/** `text` written at `x` on the line `y`. */
export function say(text: string, x: number, y: number, { size, color = "", font = "", ...more }: Words): string {
    const { paint = filled(color), weight = 400, at = "left" } = more;
    const isRight = isFromRight(text);
    // The fonts for letters from the right have none that are heavier.
    const heavy = font.endsWith(" Black") ? 900 : isRight ? Math.min(700, weight) : weight;
    const isTight = size > 60 && !isRight && !SQUARE.test(text) && !JOINED.test(font);
    const said = [
        `font-family="${familyOf(text, font)}" font-size="${n(size)}"`,
        heavy === 400 ? "" : `font-weight="${heavy}"`,
        at === "left" ? "" : `text-anchor="${at === "middle" ? "middle" : "end"}"`,
        isTight ? `letter-spacing="${n(size * -0.015)}"` : "",
        paint,
    ];
    return `<text x="${n(x)}" y="${n(y)}" ${said.filter(Boolean).join(" ")}>${escaped(text)}</text>`;
}

const escaped = (text: string): string =>
    text.replace(/\p{Cc}/gu, " ").replace(/[&<>"]/g, (letter) => `&#${letter.charCodeAt(0)};`);

/** What `text` is written in: first the font that has its letters, and then the theme's. */
function familyOf(text: string, font: string): string {
    const [, own = font] = OWN.find(([letters]) => letters.test(text)) ?? [];
    // Some programs know "Sitka Banner" only as "Sitka".
    const all = [...new Set([own, font, font.replace(/ \S+$/, ""), "Segoe UI"])].filter(Boolean);
    return [...all.map((name) => `'${name.replace(/['"\\&<>]/g, "")}'`), "system-ui", "sans-serif"].join(", ");
}

const OWN: readonly (readonly [letters: RegExp, font: string])[] = [
    [/[\u3040-\u30ff]/, "Yu Gothic UI"],
    [/[\uac00-\ud7af]/, "Malgun Gothic"],
    [SQUARE, "Microsoft YaHei UI"],
    [FROM_RIGHT, "Segoe UI"],
];
