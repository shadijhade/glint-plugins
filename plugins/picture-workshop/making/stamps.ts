// What pictures are marked with: a logo, or some words.

import { pictureOf, type Item, type Seen } from "glint";
import { lettering, widthOf } from "./lettering.ts";
import type { Size } from "./recipe.ts";

export interface Stamp {
    /** How large it is by itself. On a picture it has the same shape. */
    size: Size;
    /** Draws it as large as this. */
    draw(size: Size): Seen | Promise<Seen>;
}

export async function logoStamp(logo: Item): Promise<Stamp> {
    const picture = logo.type === "svg" ? pictureOf(await logo.bytes()) : logo.picture();
    return {
        size: await picture.size(),
        // As a small file: it can go to many places, and so Glint reads the logo once and not for each of them.
        draw: ({ width, height }) => picture.resize(width, height).encode("png"),
    };
}

/** White words with a dark rim, so that they can be read on any picture. */
export function wordStamp(words: string): Stamp {
    return {
        size: { width: Math.ceil((widthOf(words) + 0.2) * 100), height: 140 },
        draw(size) {
            const letters = size.height / 1.4;
            // The stamp is as wide as they are, so nothing is left out though its sides are whole pixels.
            const line = { text: words, x: size.width / 2, y: letters, letters, width: Infinity };
            return lettering(size, [line], "#ffffff", "#000000");
        },
    };
}
