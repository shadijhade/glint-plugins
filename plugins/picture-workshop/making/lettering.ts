// Letters on pictures: an SVG with the words, which Glint draws with the fonts of the PC, whatever script they are in.

import type { Size } from "./recipe.ts";

/** A line of words, of which `x` is the middle and `y` the foot. */
export interface Line {
    text: string;
    x: number;
    y: number;
    /** How high its letters are. */
    letters: number;
    /** How much room there is for it from left to right. */
    width: number;
}

/** A picture of this `size` with nothing on it but the `lines`, in one color and with a `rim` in another. */
export function lettering(
    { width, height }: Size,
    lines: readonly Line[],
    color: string,
    rim = "none",
): Uint8Array<ArrayBuffer> {
    const texts = lines.map(({ text, x, y, letters, width }) => {
        const words = escaped(shortened(text, width / letters));
        return `<text x="${x}" y="${y}" font-size="${letters}" stroke-width="${letters / 12}">${words}</text>`;
    });
    // The rim is drawn first: it lies behind the letters and makes them no thinner.
    const look = `fill="${color}" stroke="${rim}" stroke-linejoin="round" paint-order="stroke"`;
    const font = `font-family="Segoe UI" text-anchor="middle" xml:space="preserve"`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" ${look} ${font}>`;
    return new TextEncoder().encode(`${svg}${texts.join("")}</svg>`);
}

/** A `text` that is wider than `most` without a part of its middle, as the end of a name often tells files apart. */
export function shortened(text: string, most: number): string {
    if (widthOf(text) <= most) return text;
    const signs = Array.from(new Intl.Segmenter().segment(text), ({ segment }) => segment);
    for (let left = signs.length - 1; left > 1; left -= 1) {
        const [begin, end] = [Math.ceil(left / 2), signs.length - Math.floor(left / 2)];
        const short = `${signs.slice(0, begin).join("")}…${signs.slice(end).join("")}`;
        if (widthOf(short) <= most) return short;
    }
    return "…";
}

/** How wide signs are in Segoe UI, as parts of the height of its letters: rather too much than too little. */
const WIDTHS: readonly (readonly [RegExp, number])[] = [
    [/\p{Mn}/u, 0],
    [/[ijlIft.,:;'!()[\]]|\s/, 0.35],
    [/\p{Emoji_Presentation}/u, 1.4],
    // The numbers stand for Tamil to Malayalam and for wide Latin letters, and below for those in Arabic and Hebrew.
    [/[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}\u0b80-\u0d7f\uff01-\uff60ЩЮ№‰—]/u, 1.1],
    [/[MWmw@%&©®™…ÆæŒœωώЖжМмШшщыюф\u0633-\u0636\u05e9]/, 0.92],
    [/[\p{Lu}\p{sc=Georgian}]/u, 0.72],
];

/** About how wide a `text` is, as a part of the height of its letters. */
export function widthOf(text: string): number {
    let width = 0;
    for (const sign of text) width += WIDTHS.find(([signs]) => signs.test(sign))?.[1] ?? 0.57;
    return width;
}

function escaped(text: string): string {
    return text.replace(/\p{Cc}/gu, " ").replace(/[&<>"]/g, (sign) => `&#${sign.charCodeAt(0)};`);
}
