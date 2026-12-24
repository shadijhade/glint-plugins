// Woven cloth: threads that go over and under those across them, with stripes in both directions as a tartan has.

import { type Dice, dice } from "../chance.ts";
import { behindName, behindWindow, HEAD, type How, type Maker, slider, tiled } from "./maker.ts";
import { inRound } from "./noise.ts";
import { path, pen, short, tag } from "./svg.ts";

export const weave: Maker = {
    id: "weave",
    label: "Woven cloth",
    detail: "Colored threads, over and under each other",
    uses: ["scene", "pattern", "head"],
    sliders: [
        slider("size", "Width of the threads", 0, 100, 35),
        slider("over", "Threads that each one crosses", 1, 3, 2),
        slider("gap", "Gaps", 0, 100, 35),
        slider("stripes", "Stripes", 0, 5, 3),
    ],
    draw(how) {
        const { size } = how.values;
        if (how.use === "pattern") {
            const wide = 6 + Math.round(size * 0.16);
            return tiled(THREADS * wide, THREADS * wide, 0.44, "", cloth(how, wide));
        }
        const isHead = how.use === "head";
        const wide = isHead ? 5 + size * 0.12 : 26 + size * 0.7;
        const side = wide * THREADS;
        const [far, down] = isHead ? [HEAD.wide, HEAD.high] : [1880, 1610];
        const places: string[] = [];
        // What goes over the edge of one piece lies on the next, so there is one before the first that is seen.
        for (let x = -side; x < far; x += side) {
            for (let y = -side; y < down; y += side) places.push(`<use href='#c' x='${short(x)}' y='${short(y)}'/>`);
        }
        const cloths = tag("g", { transform: isHead ? undefined : "translate(-390 130) rotate(-24)" }, places.join(""));
        return isHead
            ? behindName(tag("g", { id: "c" }, cloth(how, wide)), cloths)
            : behindWindow(tag("g", { id: "c" }, cloth(how, wide)), cloths);
    },
};

/** How many threads there are until all begins anew. It can be divided by each way to weave. */
const THREADS = 24;

const COLORS = [
    { stroke: "@accent", much: 0.35 },
    { stroke: "@accent", much: 0.8 },
    { stroke: "@second", much: 0.8 },
    { stroke: "@folder", much: 0.75 },
] as const;

/** A piece of cloth that goes on without a seam. */
function cloth({ use, seed, values }: How, wide: number): string {
    const colors = stripesOf(dice(`${seed} stripes`), values.stripes);
    const all = COLORS.map(() => pen());
    const gap = wide * (0.04 + values.gap * 0.0035);
    const { over } = values;
    // A thread that goes over only one other is thinner, or no more than a dot of it would be seen.
    const thick = (wide - gap) * (over === 1 ? 0.6 : 1);
    // The round ends of a thread are a part of its length.
    const long = over * wide - gap - thick;
    for (let thread = 0; thread < THREADS; thread += 1) {
        const [lines, middle] = [all[colors[thread]], (thread + 0.5) * wide];
        for (let at = 0; at < THREADS; at += over * 2) {
            // Where the thread that goes down is not on top, the one that goes to the side is.
            for (const from of placesOf(thread + at, over, use)) {
                const start = from * wide + (gap + thick) / 2;
                lines.move(middle, start).line(middle, start + long);
            }
            for (const from of placesOf(thread + at + 1, over, use)) {
                const start = from * wide + (gap + thick) / 2;
                lines.move(start, middle).line(start + long, middle);
            }
        }
    }
    const looks = { fill: "none", "stroke-width": thick, "stroke-linecap": "round" };
    return tag(
        "g",
        looks,
        all.map((lines, at) => path(lines, { stroke: COLORS[at].stroke, "stroke-opacity": COLORS[at].much })).join(""),
    );
}

/** Where a thread comes up. If it goes over the edge of a tile, it is there again before the first one. */
function placesOf(at: number, over: number, use: How["use"]): number[] {
    const from = inRound(at, THREADS);
    return use === "pattern" && from + over > THREADS ? [from, from - THREADS] : [from];
}

/** The color of each thread: a few stripes, and then the same ones back again. */
function stripesOf(throws: Dice, many: number): number[] {
    const half = Array.from({ length: THREADS / 2 }, () => 0);
    for (let stripe = 0; stripe < many; stripe += 1) {
        const [at, wide, color] = [throws.whole(0, half.length - 1), throws.whole(1, 3), 1 + (stripe % 3)];
        for (let thread = at; thread < Math.min(half.length, at + wide); thread += 1) half[thread] = color;
    }
    return [...half, ...half.reverse()];
}
