// The night sky as an old chart shows it: stars of all sizes, constellations, and the circles that they turn in.

import { type Dice, dice } from "../chance.ts";
import { behindName, HEAD, type How, type Maker, repeated, SCENE, slider, tiled } from "./maker.ts";
import { inRound } from "./noise.ts";
import { drawing, graded, path, type Pen, pen, type Point, radiant, short, type Stop, tag } from "./svg.ts";

export const stars: Maker = {
    id: "stars",
    label: "Constellations",
    detail: "A chart of the night sky",
    uses: ["scene", "pattern", "head"],
    sliders: [
        slider("stars", "Stars", 5, 100, 50),
        slider("signs", "Constellations", 0, 9, 5),
        slider("milky", "Milky Way", 0, 100, 50),
        slider("circles", "Circles of the chart", 0, 8, 4),
    ],
    draw(how) {
        if (how.use === "pattern") return tile(how);
        return how.use === "head" ? head(how) : scene(how);
    },
};

/** Where the constellations of a scene are, the first ones first. */
const PLACES: readonly Point[] = [
    [360, 800],
    [1280, 260],
    [1180, 760],
    [760, 420],
    [1460, 560],
    [700, 850],
    [240, 420],
    [1000, 130],
    [1500, 880],
];

function scene({ seed, values }: How): string {
    const { wide, high } = SCENE;
    const throws = dice(`${seed} milky`);
    // The Milky Way goes from the lower left up to the right.
    const [middleX, middleY, turn] = [throws.between(950, 1150), throws.between(480, 620), throws.between(-38, -24)];
    const [toX, toY] = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180)];
    const milk = values.milky / 100;
    const sky = skyOf(1.15);
    const all = dice(`${seed} stars`);
    for (let nth = 0; nth < 700; nth += 1) {
        const [x, y, size] = [all.next() * wide, all.next() * high, all.next()];
        const [along, aside] = [all.between(-1100, 1100), all.bell() * 95];
        if (nth < values.stars * 5) sky.put(x, y, size);
        if (nth < values.stars * 14 * milk) {
            sky.put(middleX + toX * along - toY * aside, middleY + toY * along + toX * aside, size * 0.97);
        }
    }
    const place = { cx: middleX, cy: middleY, transform: `rotate(${short(turn)} ${short(middleX)} ${short(middleY)})` };
    return drawing(
        wide,
        high,
        tag("defs", {}, milkOf("a", "@accent", 0.36 * milk) + milkOf("b", "@second", 0.32 * milk)),
        tag("ellipse", { ...place, rx: 1050, ry: 270, fill: "url(#a)" }),
        tag("ellipse", { ...place, rx: 560, ry: 120, fill: "url(#b)" }),
        circles([1230, 1120], 210, values.circles, 1.5),
        sky.drawn(),
        signsOf(dice(`${seed} signs`), values.signs, PLACES, 1),
    );
}

function head({ seed, values }: How): string {
    const { from, wide, high } = HEAD;
    const sky = skyOf(0.6);
    const all = dice(`${seed} stars`);
    for (let nth = 0; nth < values.stars * 3.5; nth += 1) {
        sky.put(all.between(from, wide), all.next() * high, all.next());
    }
    const places = [1880, 1690, 1510, 1340, 1180].map((x): Point => [x, 50]);
    return behindName(
        milkOf("a", "@accent", values.milky * 0.0045),
        tag("ellipse", { cx: 1720, cy: 60, rx: 620, ry: 60, fill: "url(#a)", transform: "rotate(-3 1720 60)" }),
        circles([1830, 190], 56, values.circles, 0.9),
        sky.drawn(),
        signsOf(dice(`${seed} signs`), Math.ceil(values.signs / 2), places, 0.4),
    );
}

/** In a tile the Milky Way goes from corner to corner, so that it goes on in the next one. */
function tile({ seed, values }: How): string {
    const side = 420;
    const sky = skyOf(0.75);
    const put = (x: number, y: number, size: number) => {
        for (const [atX, atY] of repeated(inRound(x, side), inRound(y, side), 20, side)) sky.put(atX, atY, size);
    };
    const all = dice(`${seed} stars`);
    for (let nth = 0; nth < 200; nth += 1) {
        const [x, y, size, aside] = [all.next() * side, all.next() * side, all.next(), all.bell() * 24];
        if (nth < values.stars * 2) put(x, y, size);
        if (nth < values.stars * values.milky * 0.03) put(x + aside, side - x + aside, size * 0.9);
    }
    const milk = Array.from({ length: 9 }, (_, nth): Stop => {
        const strong = (1 + Math.cos((nth * Math.PI) / 2)) / 2;
        return [nth / 8, "@accent", strong ** 2 * values.milky * 0.0025];
    });
    const places: readonly Point[] = [
        [105, 110],
        [315, 310],
        [320, 95],
        [100, 320],
    ];
    return tiled(
        side,
        side,
        0.8,
        graded("milk", milk, [0, 0], [side, side]),
        tag("rect", { width: side, height: side, fill: "url(#milk)" }),
        repeated(210, 210, 44 * 9.2, side)
            .map((place) => circles(place, 44, values.circles, 0.9))
            .join(""),
        sky.drawn(),
        signsOf(dice(`${seed} signs`), Math.ceil(values.signs / 2.3), places, 0.55, "@text"),
    );
}

/** A sky with no stars in it yet. `scale` is how large they are. */
function skyOf(scale: number) {
    const [small, middling, large, shining] = [pen(), pen(), pen(), pen()];
    const dots = (lines: Pen, wide: number, stroke: string, much: number) =>
        path(lines, { stroke, "stroke-opacity": much, "stroke-width": wide * scale, "stroke-linecap": "round" });
    return {
        /** Puts a star at a place. The nearer `size` is to 1 the larger it is, and only the last few have rays. */
        put(x: number, y: number, size: number) {
            if (size < 0.68) small.dot(x, y);
            else if (size < 0.9) middling.dot(x, y);
            else if (size < 0.965) large.dot(x, y);
            else rays(shining, x, y, (9 + (size - 0.965) * 400) * scale);
        },
        drawn: () =>
            dots(small, 2.8, "@text", 0.45) +
            dots(middling, 4.4, "@text", 0.7) +
            dots(large, 7, "@folder", 0.95) +
            path(shining, { fill: "@second" }),
    };
}

/** A star with four rays. */
function rays(lines: Pen, x: number, y: number, far: number) {
    const middle: Point = [x, y];
    lines
        .move(x, y - far)
        .bend(middle, x + far * 0.7, y)
        .bend(middle, x, y + far)
        .bend(middle, x - far * 0.7, y)
        .bend(middle, x, y - far)
        .close();
}

/** The light of the Milky Way. */
const milkOf = (id: string, color: string, much: number): string =>
    radiant(id, [
        [0, color, much],
        [1, color, 0],
    ]);

/** The circles in which the stars turn. Every other one has the marks of the hours. */
function circles([x, y]: Point, step: number, count: number, thin: number): string {
    const marks = { "stroke-dasharray": `${short(thin)} ${short(thin * 9)}`, "stroke-width": thin * 7 };
    const all = Array.from({ length: count }, (_, nth) =>
        tag("circle", { cx: x, cy: y, r: step * (nth + 1.2), ...(nth % 2 ? marks : {}) }),
    );
    const look = { fill: "none", stroke: "@accent", "stroke-opacity": 0.4, "stroke-width": thin };
    return count > 0 ? tag("g", look, all.join("")) : "";
}

/** So `many` constellations, each round one of the `places`. */
function signsOf(throws: Dice, many: number, places: readonly Point[], scale: number, stroke = "@accent"): string {
    const [lines, dots, rings] = [pen(), pen(), pen()];
    places.forEach(([middleX, middleY], nth) => {
        const all = signOf(throws).map(([x, y]): Point => [middleX + x * scale, middleY + y * scale]);
        if (nth >= many) return;
        for (const [from, to] of treeOf(all)) join(lines, all[from], all[to], 13 * scale);
        for (const [x, y] of all) dots.dot(x, y);
        rings.circle(...all[0], 13 * scale);
    });
    const line = { fill: "none", stroke, "stroke-width": Math.max(1, 2 * scale) };
    return (
        path(lines, { ...line, "stroke-opacity": 0.65 }) +
        path(rings, line) +
        path(dots, { ...line, "stroke-width": 12 * scale, "stroke-linecap": "round" })
    );
}

/** The stars of a constellation round its middle, none too near to another. */
function signOf(throws: Dice): Point[] {
    const all: Point[] = [];
    const count = throws.whole(5, 8);
    for (let nth = 0; nth < 60; nth += 1) {
        const place: Point = [throws.between(-150, 150), throws.between(-105, 105)];
        const isFree = all.every(([x, y]) => Math.hypot(x - place[0], y - place[1]) > 62);
        if (isFree && all.length < count) all.push(place);
    }
    return all;
}

/** The shortest lines that join all of the `stars`, each from one of them to another. */
function treeOf(stars: readonly Point[]): [from: number, to: number][] {
    const lines: [number, number][] = [];
    const joined = [0];
    const left = new Set(stars.keys());
    left.delete(0);
    while (left.size > 0) {
        let [best, line]: [number, [number, number]] = [Infinity, [0, 0]];
        for (const from of joined) {
            for (const to of left) {
                const long = Math.hypot(stars[from][0] - stars[to][0], stars[from][1] - stars[to][1]);
                if (long < best) [best, line] = [long, [from, to]];
            }
        }
        lines.push(line);
        joined.push(line[1]);
        left.delete(line[1]);
    }
    return lines;
}

/** A line from one star to another that ends a little before each of them. */
function join(lines: Pen, [fromX, fromY]: Point, [toX, toY]: Point, gap: number) {
    const long = Math.hypot(toX - fromX, toY - fromY);
    const [x, y] = [((toX - fromX) / long) * gap, ((toY - fromY) / long) * gap];
    lines.move(fromX + x, fromY + y).line(toX - x, toY - y);
}
