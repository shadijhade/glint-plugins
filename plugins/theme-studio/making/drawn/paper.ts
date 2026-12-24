// Sheets of colored paper on top of each other, each cut along a wavy line, with a soft shadow on the one below.

import { dice } from "../chance.ts";
import { HEAD, type How, type Maker, SCENE, slider } from "./maker.ts";
import { type Field, field, rough } from "./noise.ts";
import { drawing, path, pen, type Point, tag } from "./svg.ts";

export const paper: Maker = {
    id: "paper",
    label: "Cut paper",
    detail: "Sheets of paper with soft shadows",
    uses: ["scene", "head"],
    sliders: [
        slider("sheets", "Sheets", 2, 10, 7),
        slider("wavy", "Waves", 0, 100, 50),
        slider("shadow", "Shadow", 0, 100, 50),
        slider("reach", "How far the sheets reach", 0, 100, 50),
    ],
    draw({ use, seed, values }) {
        const isHead = use === "head";
        const { wide, high } = isHead ? HEAD : SCENE;
        const waves = rough(field(dice(`${seed} waves`)), 2, 0.4);
        const corner: Point = [dice(`${seed} corner`).between(1480, 1680), 1120];
        const [shapes, sheets]: string[][] = [[], []];
        for (let nth = 0; nth < values.sheets; nth += 1) {
            const near = nth / (values.sheets - 1);
            const edge = isHead ? edgeInHead(waves, near, values) : edgeInScene(waves, near, corner, values);
            const beside = wide + 300;
            const shape = pen()
                .soft(edge)
                .line(beside, edge[edge.length - 1][1])
                .line(beside, high + 300)
                .close();
            shapes.push(path(shape, { id: `s${nth}` }));
            sheets.push(sheetOf(nth, near, (isHead ? 0.34 : 1) * (0.3 + values.shadow / 70), values.shadow));
        }
        return drawing(wide, high, tag("defs", {}, shapes.join("")), ...sheets);
    },
};

/** Where a sheet ends in a scene. The lowest one, where `near` is 0, reaches the farthest from the corner. */
function edgeInScene(waves: Field, near: number, [x, y]: Point, { sheets, wavy, reach }: How["values"]): Point[] {
    const [least, most] = [120 + 800 / sheets, 1000 + reach * 11];
    const far = most + (least - most) * near ** 0.8;
    return Array.from({ length: 24 }, (_, at): Point => {
        const way = Math.PI * (0.7 + (at / 23) * 1.1);
        // Each sheet is cut nearly as the one below it, or their edges would cross.
        const long = far * (1 + waves(way * 1.25, near * 1.7) * wavy * 0.0072);
        return [x + Math.cos(way) * long, y + Math.sin(way) * long];
    });
}

/** The same in a head, where all that is seen of an edge is a line from its foot to its top. */
function edgeInHead(waves: Field, near: number, { sheets, wavy, reach }: How["values"]): Point[] {
    const [least, most] = [40 + 240 / sheets, 480 + reach * 6];
    return Array.from({ length: 15 }, (_, at): Point => {
        const y = 120 - at * 10;
        const wave = waves(y / 95 + near * 0.5, near * 3) * 130 + (50 - y) * 0.5;
        return [HEAD.wide - most + (most - least) * near + wave * (wavy / 50), y];
    });
}

/** How broad the shadow is in each of its layers. All of them are over each other at the edge of a sheet. */
const SHADES = [5, 11, 18, 27, 38, 52, 70];

/** A sheet in its color, and its shadow on those below it. */
function sheetOf(nth: number, near: number, scale: number, shadow: number): string {
    const sheet = (says: Record<string, string | number>) => tag("use", { href: `#s${nth}`, ...says });
    const shades = SHADES.map((wide) => sheet({ "stroke-width": wide * scale }));
    const around = { fill: "none", stroke: "#000000", "stroke-opacity": 0.01 + shadow * 0.0006 };
    const fill = near > 0.75 ? `@second-${Math.round(20 + near * 55)}` : `@accent-${Math.round(12 + near * 58)}`;
    return tag("g", around, shades.join("")) + sheet({ fill });
}
