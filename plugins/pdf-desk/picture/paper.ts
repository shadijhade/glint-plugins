// Pages with a picture on each.

import { toBytes } from "../pdf/bytes.ts";
import type { Draft } from "../pdf/draft.ts";
import { dictWith, nameOf, streamOf, type Ref } from "../pdf/values.ts";
import type { Embedded } from "./embed.ts";

/** The size of the pages: that of a paper, or for each page that of its picture. */
export type Paper = "picture" | "a4" | "letter";

/** The width and the height of each paper in points, of which 72 are an inch. */
const PAPERS = { a4: [595.276, 841.89], letter: [612, 792] };

export const POINTS_IN_MM = 72 / 25.4;

/** How many pixels a screen has to an inch, for a picture that says nothing of it. */
const SCREEN = 96;

/**
 * The longest side that a page gets by what its picture says, in points: a sheet of A2. Many cameras write 72 pixels to an
 * inch, which would make a page larger than a table. Such a picture gets one as long as a sheet of A4.
 */
const LONGEST = 1191;

/** What brings the unit square, which a picture fills, into each of the eight ways that EXIF has for a picture to be held. */
const TURNS = [
    [1, 0, 0, 1, 0, 0],
    [-1, 0, 0, 1, 1, 0],
    [-1, 0, 0, -1, 1, 1],
    [1, 0, 0, -1, 0, 1],
    [0, -1, -1, 0, 1, 1],
    [0, -1, 1, 0, 0, 1],
    [0, 1, 1, 0, 0, 0],
    [0, 1, -1, 0, 1, 0],
];

/** Adds a page with the picture upright in its middle, and a `margin` in points around it. */
export function addPage(draft: Draft, picture: Embedded, paper: Paper, margin: number, tree: Ref): Ref {
    const isSideways = picture.orientation > 4;
    const [wide, high] = isSideways ? [picture.height, picture.width] : [picture.width, picture.height];
    const [width, height] = sizeOf(wide, high, picture.density, paper, margin);
    const scale = Math.min((width - 2 * margin) / wide, (height - 2 * margin) / high);
    const [x, y] = [(width - wide * scale) / 2, (height - high * scale) / 2];
    const [a, b, c, d, e, f] = TURNS[picture.orientation - 1];
    const [across, up] = [wide * scale, high * scale];
    const matrix = [a * across, b * up, c * across, d * up, e * across + x, f * up + y].map(rounded);
    return draft.add(
        dictWith({
            Type: nameOf("Page"),
            Parent: tree,
            MediaBox: [0, 0, rounded(width), rounded(height)],
            Resources: dictWith({ XObject: dictWith({ Picture: picture.ref }) }),
            Contents: draft.add(streamOf(new Map(), toBytes(`q ${matrix.join(" ")} cm /Picture Do Q`))),
        }),
    );
}

/** The size of the page for a picture of so many pixels. A paper lies on its side for one that is wider than high. */
function sizeOf(wide: number, high: number, density = SCREEN, paper: Paper, margin: number): number[] {
    if (paper !== "picture") {
        const [short, long] = PAPERS[paper];
        return wide > high ? [long, short] : [short, long];
    }
    const longest = Math.max(wide, high);
    const scale = (longest * 72) / density <= LONGEST ? 72 / density : PAPERS.a4[1] / longest;
    return [wide * scale + 2 * margin, high * scale + 2 * margin];
}

const rounded = (number: number): number => Math.round(number * 1000) / 1000;
