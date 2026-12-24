// Rain on a window in the evening: drops of all sizes, some that run down, and the lights of a street far behind them.

import { dice } from "../chance.ts";
import { behindName, HEAD, type How, type Maker, repeated, SCENE, slider, tiled, type Use } from "./maker.ts";
import { along } from "./noise.ts";
import { drawing, graded, path, pen, type Point, short, tag } from "./svg.ts";

export const rain: Maker = {
    id: "rain",
    label: "Rain on the window",
    detail: "Drops on glass, and lights far behind them",
    uses: ["scene", "pattern", "head"],
    sliders: [
        slider("drops", "Drops", 5, 100, 50),
        slider("size", "Size of the drops", 0, 100, 45),
        slider("running", "Running drops", 0, 100, 40),
        slider("lights", "Lights behind", 0, 100, 50),
    ],
    draw(how) {
        const pane = PANES[how.use];
        const all = [lightsOf(how, pane), dropsOf(how, pane)];
        if (how.use === "pattern") return tiled(pane.wide, pane.high, 0.75, DEFS, ...all);
        if (how.use === "head") return behindName(DEFS, ...all);
        return drawing(pane.wide, pane.high, tag("defs", {}, DEFS), ...all);
    },
};

/** How large a window is, and what is on it and behind it. */
interface Pane {
    /** How far from the left there is something on it. */
    from: number;
    wide: number;
    high: number;
    /** How many drops there are at most, and how large they are, where 1 is as in a scene. */
    drops: number;
    scale: number;
    /** How many lights there are for each step of the slider, how large they are, and how strong. */
    often: number;
    large: number;
    strong: number;
}

const PANES: Readonly<Record<Use, Pane>> = {
    scene: { from: 0, ...SCENE, drops: 260, scale: 1, often: 0.36, large: 1, strong: 1 },
    pattern: { from: 0, wide: 440, high: 440, drops: 80, scale: 0.62, often: 0.09, large: 0.6, strong: 0.6 },
    head: { ...HEAD, drops: 95, scale: 0.45, often: 0.36, large: 0.36, strong: 1 },
};

/** A drop shows the world upside down: the ground at its top and the bright sky at its foot. */
const DROP = pen()
    .move(0, -18)
    .curve([9, -18], [15, -8], 15, 2)
    .arc(15, -15, 2)
    .curve([-15, -8], [-9, -18], 0, -18)
    .close();

/** The bright line at the upper left of a drop. */
const SHINE = path(pen().move(-8.5, 0).bend([-7.5, -8.5], -1.5, -11.5), {
    fill: "none",
    stroke: "#ffffff",
    "stroke-linecap": "round",
    "stroke-opacity": 0.9,
    "stroke-width": 3.2,
});

/** The water in a drop, that in its trail, and the drop itself. */
const DEFS =
    graded("w", [
        [0, "@accent", 0.5],
        [0.45, "@accent", 0.2],
        [1, "#ffffff", 0.8],
    ]) +
    graded("t", [
        [0, "@accent", 0],
        [1, "@accent", 0.2],
    ]) +
    tag(
        "g",
        { id: "d" },
        path(DROP, { fill: "url(#w)", stroke: "@accent", "stroke-opacity": 0.4, "stroke-width": 1.4 }) + SHINE,
    );

/** Where something is on a pane that reaches so far from its middle. On a tile it is beyond the edges too. */
const placesOf = (use: Use, { wide, high }: Pane, x: number, y: number, reach: number): readonly Point[] =>
    use === "pattern" ? repeated(x, y, reach, wide, high) : [[x, y]];

/** The drops, none of them over another, with a mist of small ones between them. */
function dropsOf({ use, seed, values }: How, pane: Pane): string {
    const { from, wide, high } = pane;
    const scale = pane.scale * (0.55 + values.size * 0.01);
    const throws = dice(`${seed} drops`);
    const [fine, finer] = [pen(), pen()];
    const there: { x: number; y: number; reach: number }[] = [];
    const [trails, drops]: string[][] = [[], []];
    for (let nth = 0; nth < (pane.drops * values.drops) / 100; nth += 1) {
        const [x, y] = [throws.between(from, wide), throws.next() * high];
        const size = (0.3 + throws.next() ** 3 * 1.9) * scale;
        const [runs, long, chance] = [throws.next() * 100, throws.between(90, 330) * size, throws.next()];
        const [turn, broad] = [throws.between(-1, 1), throws.between(0.82, 1.14)];
        for (let dot = 0; dot < 5; dot += 1) {
            const lines = dot === 0 ? fine : finer;
            const [dotX, dotY] = [throws.between(from, wide), throws.next() * high];
            for (const at of placesOf(use, pane, dotX, dotY, 6)) lines.dot(...at);
        }
        // Where the names of places are there is less rain.
        if (use === "scene" && chance > 0.45 + along(x + y * 0.8, 200, 1300) * 0.55) continue;
        const reach = 19 * size;
        if (there.some((other) => Math.hypot(other.x - x, other.y - y) < (other.reach + reach) * 1.15)) continue;
        there.push({ x, y, reach });
        const isRunning = runs < values.running * 0.6 && size > scale * 0.45;
        const scales = `${short(size * broad, 2)} ${short(size, 2)}`;
        for (const [atX, atY] of placesOf(use, pane, x, y, isRunning ? long + reach : reach * 1.3)) {
            drops.push(`<use href='#d' transform='translate(${short(atX)} ${short(atY)}) scale(${scales})'/>`);
            if (isRunning) trails.push(trail(atX, atY, 11 * size * broad, long, turn));
        }
    }
    const dots = { stroke: "@text", "stroke-linecap": "round" };
    return (
        path(finer, { ...dots, "stroke-width": 3 * scale, "stroke-opacity": 0.3 }) +
        path(fine, { ...dots, "stroke-width": 6 * scale, "stroke-opacity": 0.25 }) +
        trails.join("") +
        drops.join("")
    );
}

/** The wet way that a running drop leaves above it. */
function trail(x: number, y: number, half: number, long: number, turn: number): string {
    const [topX, topY, middle] = [x + turn * half * 1.4, y - long, y - long * 0.45];
    const way = pen()
        .move(topX, topY)
        .curve([topX + half * 0.5, middle], [x + half, middle], x + half, y)
        .line(x - half, y)
        .curve([x - half, middle], [topX - half * 0.5, middle], topX, topY)
        .close();
    return path(way, { fill: "url(#t)" });
}

/** Lights so far behind the glass that they are only round spots. */
function lightsOf({ use, seed, values }: How, pane: Pane): string {
    const { from, wide, high, often, large, strong } = pane;
    const throws = dice(`${seed} lights`);
    const all: string[] = [];
    for (let nth = 0; nth < values.lights * often; nth += 1) {
        let [x, y] = [throws.between(from, wide), throws.next() * high];
        // Most of those in a scene are at the lower right.
        if (use === "scene") [x, y] = [wide * (1 - (x / wide) ** 1.5), high * 0.4 + y * 0.6];
        const [size, color] = [throws.between(34, 100) * large, throws.one(["@second", "@folder", "@accent"])];
        const much = throws.between(0.12, 0.34) * strong;
        const rim = { stroke: color, "stroke-opacity": much * 0.7, "stroke-width": 2 * large };
        for (const [cx, cy] of placesOf(use, pane, x, y, size + 1)) {
            all.push(tag("circle", { cx, cy, r: size, fill: color, "fill-opacity": much, ...rim }));
        }
    }
    return all.join("");
}
