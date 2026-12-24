// Dots as in an old print: large where there is much ink, small where there is little, and in two inks side by side.

import { dice } from "../chance.ts";
import { HEAD, type How, type Maker, SCENE, slider, tiled } from "./maker.ts";
import { type Field, field, inRound, rough, within } from "./noise.ts";
import { drawing, path, type Pen, pen, type Point } from "./svg.ts";

export const halftone: Maker = {
    id: "halftone",
    label: "Halftone dots",
    detail: "Dots of two inks, as in an old print",
    uses: ["scene", "pattern", "head"],
    sliders: [
        slider("size", "Distance between the dots", 0, 100, 40),
        slider("much", "How much ink", 10, 100, 50),
        slider("waves", "Waves", 0, 100, 50),
        slider("second", "Second ink", 0, 100, 60),
    ],
    draw: (how) => (how.use === "pattern" ? tile(how) : print(how)),
};

/** Much ink at the lower right, and less and less from there. */
function print({ use, seed, values }: How): string {
    const isHead = use === "head";
    const { wide, high } = isHead ? HEAD : SCENE;
    const gap = isHead ? 12 + values.size * 0.1 : 28 + values.size * 0.3;
    const long = isHead ? 190 : 560;
    const [wave, other] = [rough(field(dice(`${seed} ink`)), 2, 0.35), field(dice(`${seed} second`))];
    // The land is turned, or its hills would stand in rows with the window.
    const turned = (land: Field, x: number, y: number) => land((x * 0.8 + y * 0.6) / long, (y * 0.8 - x * 0.6) / long);
    const slope: Field = isHead ? (x, y) => (x - 1590) / 540 + y / 900 : (x, y) => (x * 0.84 + y * 0.82 - 1240) / 1000;
    const usual = 0.38 + (values.much - 50) * 0.009;
    const ink: Field = (x, y) => within(usual + slope(x, y) + turned(wave, x, y) * values.waves * 0.013, 0, 0.85);
    const some = within(values.second / 20);
    const part: Field = (x, y) => within(values.second * 0.009 + turned(other, x, y) * 1.6) * some;
    const first: Field = (x, y) => ink(x, y) * (1 - part(x, y) * 0.9);
    const second: Field = (x, y) => ink(x, y) * part(x, y);
    return drawing(
        wide,
        high,
        inkOf("@accent", gap, first, placesOf(wide, high, gap, 0.32)),
        inkOf("@second", gap, second, placesOf(wide, high, gap, 1.1)),
    );
}

/** Clouds of the one ink, and of the other where the first has none. */
function tile({ seed, values }: How): string {
    const gap = 16 + 2 * Math.round(values.size * 0.08);
    const count = 2 * Math.round(240 / gap);
    const side = count * gap;
    const land = field(dice(`${seed} ink`), 2, 2);
    const wave: Field = (x, y) => land((x / side) * 2 + 0.3, (y / side) * 2 + 0.3) * (0.25 + values.waves * 0.013);
    const much = values.much * 0.005 - 0.08;
    // Each second row stands between those over it and under it. What is on the first edge is on the last one too.
    const places = (aside: number) =>
        Array.from({ length: (count + 1) * (count * 2 + 1) }, (_, at): Point => {
            const row = Math.floor(at / (count + 1));
            return [((at % (count + 1)) + inRound((row + aside) / 2, 1)) * gap, (row * gap) / 2];
        }).filter(([x]) => x <= side);
    const near = gap * 0.707;
    return tiled(
        side,
        side,
        0.36,
        "",
        inkOf("@accent", near, (x, y) => much + wave(x, y), places(0)),
        inkOf("@second", near, (x, y) => ((much - wave(x, y)) * values.second) / 60, places(1)),
    );
}

/** How many sizes of dots there are. */
const SIZES = 12;

/** The dots of one ink: one at each of the `places`, as large as there is ink there, from 0 to 1. */
function inkOf(color: string, gap: number, ink: Field, places: readonly Point[]): string {
    const all: Pen[] = Array.from({ length: SIZES + 1 }, () => pen());
    for (const [x, y] of places) all[Math.round(Math.sqrt(within(ink(x, y))) * SIZES)].dot(x, y);
    const look = { stroke: color, "stroke-linecap": "round", "stroke-opacity": 0.85 };
    return all
        .map((dots, size) => (size < 2 ? "" : path(dots, { ...look, "stroke-width": (size / SIZES) * gap })))
        .join("");
}

/** Places in rows that are turned by an angle, and that go over all edges. */
function placesOf(wide: number, high: number, gap: number, turn: number): Point[] {
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
    const far = Math.ceil(Math.hypot(wide, high) / 2 / gap) + 1;
    const places: Point[] = [];
    for (let row = -far; row <= far; row += 1) {
        for (let column = -far; column <= far; column += 1) {
            const x = wide / 2 + (column * cos - row * sin) * gap;
            const y = high / 2 + (column * sin + row * cos) * gap;
            if (x > -gap / 2 && y > -gap / 2 && x < wide + gap / 2 && y < high + gap / 2) places.push([x, y]);
        }
    }
    return places;
}
