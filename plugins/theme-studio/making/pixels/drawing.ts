// A pad as a drawing that a theme can have: as SVG, with one shape for each ink.

import { inkAt, inksOf, outlineOf, type Pad } from "./pad.ts";

/** The way round the shapes that some cells make together, as the text of a path. Each shape is to the right of it. */
function wayRound(size: number, isIn: (x: number, y: number) => boolean): string {
    // Corners are counted row by row. A side goes from one corner to the next: to the right, down, to the left or up.
    const row = size + 1;
    const steps = [1, row, -1, -row];
    const letters = ["h", "v", "h-", "v-"];
    const sideAt = (corner: number, way: number) => corner * 4 + (way % 4);
    const sides = new Set<number>();
    for (let y = 0; y < size; y += 1) {
        for (let x = 0; x < size; x += 1) {
            if (!isIn(x, y)) continue;
            const corner = y * row + x;
            if (!isIn(x, y - 1)) sides.add(sideAt(corner, 0));
            if (!isIn(x + 1, y)) sides.add(sideAt(corner + 1, 1));
            if (!isIn(x, y + 1)) sides.add(sideAt(corner + 1 + row, 2));
            if (!isIn(x - 1, y)) sides.add(sideAt(corner + row, 3));
        }
    }
    let text = "";
    for (const start of sides) {
        let [corner, way] = [start >> 2, start % 4];
        // One that goes on straight from another isn't where a shape begins.
        if (sides.has(sideAt(corner - steps[way], way))) continue;
        const lines: string[] = [];
        text += `M${corner % row} ${Math.floor(corner / row)}`;
        do {
            let length = 0;
            while (sides.delete(sideAt(corner, way))) {
                corner += steps[way];
                length += 1;
            }
            lines.push(`${letters[way]}${length}`);
            const right = sideAt(corner, way + 1);
            way = (sides.has(right) || right === start ? way + 1 : way + 3) % 4;
        } while (sideAt(corner, way) !== start);
        // The last line leads back to where the shape began, which "z" says as well.
        text += `${lines.slice(0, -1).join("")}z`;
    }
    return text;
}

/** What stands for an empty pad, as Glint takes no drawing with nothing in it: a cell that nobody can see. */
const NOTHING = "<path fill='@sheet' fill-opacity='.01' d='M0 0h1v1z'/>";

/**
 * `pad` as Glint reads a drawing. The outline lies under all of the others, so that nothing shines through between
 * them.
 */
export function svgOf(pad: Pad): string {
    const under = outlineOf(pad);
    const inks = inksOf(pad).sort((one, other) => Number(other === under) - Number(one === under));
    const paths = inks.map((ink) => {
        const isIn = (x: number, y: number) => (ink === under ? Boolean(inkAt(pad, x, y)) : inkAt(pad, x, y) === ink);
        return `<path fill='${ink}' d='${wayRound(pad.size, isIn)}'/>`;
    });
    return `<svg viewBox='0 0 ${pad.size} ${pad.size}' shape-rendering='crispEdges'>${paths.join("") || NOTHING}</svg>`;
}
