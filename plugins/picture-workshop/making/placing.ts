// How large a mark is on a picture, and where it goes.

import { scaled, type Size } from "./recipe.ts";

export type Where = "top left" | "top right" | "bottom left" | "bottom right" | "middle" | "all over";

/** What the person has set. The numbers are percents. */
export interface Placing {
    where: Where;
    /** How much of the picture's width or height the mark fills. */
    part: number;
    /** How far it is from the edge or from the next mark, in hundredths of the picture's shorter side. */
    distance: number;
    solid: number;
}

/** The most marks on a picture. Glint does 200 steps with one at most, and that on the page is made smaller, too. */
const MOST_MARKS = 199;

/** The size of a mark on a picture: as large as `part` of it, in the shape that the mark has. */
export function sizeOn(picture: Size, mark: Size, part: number): Size {
    const most = Math.min(picture.width / mark.width, picture.height / mark.height);
    return scaled(mark, (most * part) / 100);
}

/** The top left corners of a mark of this size on a picture: one, or many of them in rows. */
export function cornersOn(
    picture: Size,
    mark: Size,
    { where, distance }: Pick<Placing, "where" | "distance">,
): { x: number; y: number }[] {
    const gap = Math.round((Math.min(picture.width, picture.height) * distance) / 100);
    const [right, bottom] = [picture.width - mark.width - gap, picture.height - mark.height - gap];
    switch (where) {
        case "top left":
            return [{ x: gap, y: gap }];
        case "top right":
            return [{ x: right, y: gap }];
        case "bottom left":
            return [{ x: gap, y: bottom }];
        case "bottom right":
            return [{ x: right, y: bottom }];
        case "middle":
            return [{ x: middled(picture.width, mark.width), y: middled(picture.height, mark.height) }];
        case "all over":
            return allOver(picture, mark, distance);
    }
}

/** The corners of marks in rows, with twice the `distance` between them, or with more where they would be too many. */
function allOver(picture: Size, mark: Size, distance: number): { x: number; y: number }[] {
    const shorter = Math.min(picture.width, picture.height);
    // A hundredth of a thin strip is less than a pixel, which is the least that changes something.
    const more = Math.max(1, 100 / shorter);
    for (let part = distance; ; part += more) {
        const gap = Math.round((shorter * part) / 100) * 2;
        const rows = fitting(picture.height, mark.height, gap);
        const columns = fitting(picture.width, mark.width, gap);
        // Each second row has one less, and so its marks stand below the gaps of the row above.
        const fewer = Math.max(1, columns - 1);
        if (Math.ceil(rows / 2) * columns + Math.floor(rows / 2) * fewer > MOST_MARKS) continue;
        return inARow(picture.height, mark.height, gap, rows).flatMap((y, row) =>
            inARow(picture.width, mark.width, gap, row % 2 ? fewer : columns).map((x) => ({ x, y })),
        );
    }
}

/** How many things of this `length` fit into `room` in a row. One stands there in any case. */
function fitting(room: number, length: number, gap: number): number {
    return Math.max(1, Math.floor((room + gap) / (length + gap)));
}

/** Where so many things of this `length` begin when they stand in a row in the middle of `room`. */
function inARow(room: number, length: number, gap: number, count: number): number[] {
    const step = length + gap;
    const begin = middled(room, count * step - gap);
    return Array.from({ length: count }, (_, number) => begin + number * step);
}

function middled(room: number, length: number): number {
    return Math.round((room - length) / 2);
}
