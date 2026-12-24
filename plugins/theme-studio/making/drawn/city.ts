// A city by night: rows of houses, one behind the other, with light in some of the windows, and a new moon over them.

import { type Dice, dice } from "../chance.ts";
import { behindName, HEAD, type How, type Maker, SCENE, slider } from "./maker.ts";
import { field } from "./noise.ts";
import { blend, drawing, glow, graded, path, type Pen, pen, short, tag } from "./svg.ts";

export const city: Maker = {
    id: "city",
    label: "City at night",
    detail: "Rows of houses with lit windows",
    uses: ["scene", "head"],
    sliders: [
        slider("height", "Height", 10, 100, 50),
        slider("wide", "Width of the houses", 0, 100, 40),
        slider("rows", "Rows of houses", 1, 5, 3),
        slider("lights", "Lit windows", 0, 100, 45),
    ],
    draw({ use, seed, values }) {
        const isHead = use === "head";
        const { wide, high } = isHead ? HEAD : SCENE;
        const place: Place = isHead
            ? { from: HEAD.from, wide, foot: high, middle: 1860, reach: 420, tall: 0.155, size: 0.4 }
            : { from: -30, wide, foot: high, middle: 1190, reach: 480, tall: 1, size: 1 };
        const rows = Array.from({ length: values.rows }, (_, nth) => {
            // The rows count from the nearest: another one behind them leaves those that are there as they are.
            const back = values.rows - 1 - nth;
            return rowOf(`${seed} row ${back}`, 1 - back / 5, nth, values, place);
        });
        const defs = LIGHT_OF_MOON + rows.map(({ haze }) => haze).join("");
        const drawn = [sky(dice(`${seed} sky`), isHead), ...rows.map(({ houses }) => houses)];
        return isHead ? behindName(defs, ...drawn) : drawing(wide, high, tag("defs", {}, defs), ...drawn);
    },
};

/** Where a city is in a drawing. */
interface Place {
    from: number;
    wide: number;
    foot: number;
    /** Where the high houses are, and how far they reach. */
    middle: number;
    reach: number;
    /** How high the houses are, and how large what is on them is, where 1 is as in a scene. */
    tall: number;
    size: number;
}

const LIGHT_OF_MOON = glow("moon", "@second", 0.4);

/** A new moon and some stars. */
function sky(throws: Dice, isHead: boolean): string {
    const { from, wide, high } = isHead ? HEAD : { from: 0, ...SCENE };
    const size = isHead ? 13 : 62;
    const [x, y] = isHead ? [throws.between(1540, 1660), 30] : [throws.between(760, 980), throws.between(170, 260)];
    const stars = pen();
    for (let nth = 0; nth < 60; nth += 1) stars.dot(throws.between(from, wide), throws.next() ** 1.5 * high * 0.6);
    const [moon, tip] = [pen(), size * 0.92];
    moon.move(x - tip * 0.42, y - tip)
        .arc(size, x + tip, y + tip * 0.42, false, true)
        .arc(size * 0.86, x - tip * 0.42, y - tip);
    return (
        path(stars, {
            stroke: "@text",
            "stroke-opacity": 0.4,
            "stroke-width": isHead ? 1.6 : 3,
            "stroke-linecap": "round",
        }) +
        tag("circle", { cx: x, cy: y, r: size * 4.5, fill: "url(#moon)" }) +
        path(moon.close(), { fill: "@second" })
    );
}

/** How high a floor is, and how high the light in its windows. */
const [FLOOR, LIGHT] = [17, 8];

/** One row of houses, and the haze that it goes into at its foot. `near` is 1 for the nearest one. */
function rowOf(seed: string, near: number, nth: number, { height, wide: broad, lights }: How["values"], place: Place) {
    const throws = dice(seed);
    const land = field(dice(`${seed} land`), 64, 1);
    const [one, other] = [pen(), pen()];
    const columns = [pen(), pen(), pen(), pen()];
    const { size, foot } = place;
    const tall = (330 + height * 6.4) * (1.3 - near * 0.75) * place.tall;
    for (let x = place.from, house = 0; x < place.wide; house += 1) {
        // Every now and then there is a tower, narrow and higher than all around it.
        const [slim, much] = throws.does(0.13) ? [0.7, 1.35] : [1, 1];
        const wide = Math.round((3 + broad * 0.05) * throws.between(0.7, 1.7) * slim + 1) * 14 * size;
        const main = Math.exp(-(((x - place.middle) / place.reach) ** 2));
        const usual = tall * (0.17 + main * 0.6 + land(x / 170 / size, 0) * 0.14);
        const high = usual * throws.between(0.62, 1.1) * much;
        const top = foot - Math.max(high, FLOOR * 2.4 * size);
        roofed(house % 2 ? one : other, throws, x, top, wide, place);
        windows(columns, throws, x, top, wide, place);
        x += wide;
    }
    const strong = Math.round(10 + near * 26);
    const fades = (id: string, much: number) =>
        graded(id, blend(`@accent-${much}`, `@accent-${Math.round(much * 0.45)}`), [0, foot - tall], [0, foot]);
    const looks = columns.map((lines, at) =>
        path(lines, {
            stroke: at === 3 ? "@second" : "@folder",
            "stroke-opacity": 0.2 + near * 0.7,
            "stroke-width": 6 * size,
            "stroke-dasharray": lit(dice(`${seed} floors ${at}`), lights / 100, size),
        }),
    );
    return {
        haze: fades(`a${nth}`, strong) + fades(`b${nth}`, strong + 7),
        houses:
            path(one, { fill: `url(#a${nth})` }) +
            path(other, { fill: `url(#b${nth})` }) +
            (lights > 0 ? looks.join("") : ""),
    };
}

/** A house with one of the roofs that there are. */
function roofed(lines: Pen, throws: Dice, x: number, top: number, wide: number, { foot, size }: Place) {
    const [kind, high, part] = [throws.next(), throws.between(18, 60) * size, throws.between(0.2, 0.32) * wide];
    const end = x + wide;
    lines.move(x, foot);
    if (kind < 0.42) lines.line(x, top).line(end, top);
    else if (kind < 0.6) {
        const step = top - high * 0.6;
        lines
            .line(x, top)
            .line(x + part, top)
            .line(x + part, step)
            .line(end - part, step)
            .line(end - part, top)
            .line(end, top);
    } else if (kind < 0.7) lines.line(x, top - high).line(end, top);
    else if (kind < 0.78)
        lines
            .line(x, top)
            .line(x + wide / 2, top - high)
            .line(end, top);
    else {
        const [mast, tip] = [x + part * 1.6, top - high * 1.6];
        lines
            .line(x, top)
            .line(mast, top)
            .line(mast, tip)
            .line(mast + 3 * size, tip)
            .line(mast + 3 * size, top)
            .line(end, top);
    }
    lines.line(end, foot).close();
}

/** The windows of a house, one line for each that are over each other. */
function windows(columns: readonly Pen[], throws: Dice, x: number, top: number, wide: number, { foot, size }: Place) {
    for (let at = x + 14 * size; at < x + wide - 6 * size; at += 14 * size) {
        const which = throws.whole(0, columns.length);
        if (which < columns.length) columns[which].move(at, top + 13 * size).line(at, foot);
    }
}

/** On which floors there is light, as lengths of a line and of the gaps in it. */
function lit(throws: Dice, much: number, size: number): string {
    const all: number[] = [];
    let gap = 0;
    for (let floor = 0; floor < 14; floor += 1) {
        const isLit = throws.next() < much * 1.1 || floor === 0;
        if (isLit) {
            if (all.length > 0) all.push(gap);
            all.push(LIGHT);
        }
        gap = isLit ? FLOOR - LIGHT : gap + FLOOR;
    }
    return [...all, gap].map((long) => short(long * size)).join(" ");
}
