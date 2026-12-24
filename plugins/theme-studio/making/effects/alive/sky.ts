// What there is in the sky: clouds that pass by, birds, balloons, and small worlds.

import { dice } from "../../chance.ts";
import { drawing, glow, graded, path, pen, type Point, radiant, short, tag } from "../../drawn/svg.ts";
import type { Alive } from "../living.ts";

/** The round tops of a cloud over its flat foot, from its start to its end: where each is, and how large. */
const NEAR: readonly (readonly [...Point, size: number])[] = [
    [42, 96, 24],
    [78, 74, 34],
    [124, 52, 44],
    [172, 66, 36],
    [212, 84, 28],
    [246, 100, 18],
];
const FAR: typeof NEAR = [
    [30, 40, 14],
    [62, 30, 20],
    [102, 34, 17],
    [136, 24, 23],
    [172, 38, 15],
];

/** All `tops` as one shape that is closed at its foot, `lower` and to the side by so much. */
function heap(tops: typeof NEAR, foot: number, lower = 0, aside = 0, share = 1): string {
    const drawn = pen();
    for (const [x, y, size] of tops) drawn.circle(x + aside, y + lower, size * share);
    const [first, last] = [tops[0], tops[tops.length - 1]];
    // The foot has round ends, and fills what the balls leave open.
    const [from, to, high] = [first[0] - first[2] * 0.9, last[0] + last[2] * 0.9, foot - Math.max(first[1], last[1])];
    drawn
        .move(from + high, foot)
        .arc(high, from + high, foot - high * 2)
        .line(to - high, foot - high * 2)
        .arc(high, to - high, foot)
        .close();
    for (const [x, y, size] of tops.slice(1, -1)) {
        drawn
            .move(x - size * 0.8, y)
            .line(x + size * 0.8, y)
            .line(x + size * 0.6, foot - 1)
            .line(x - size * 0.6, foot - 1)
            .close();
    }
    return drawn.text;
}

/** A cloud with the light on its tops. */
function cloud(tops: typeof NEAR, wide: number, foot: number, [top, base, shade]: readonly string[]): string {
    const whole = heap(tops, foot);
    const bright = pen();
    for (const [x, y, size] of tops) bright.circle(x + size * 0.12, y - size * 0.16, size * 0.74);
    return drawing(
        wide,
        foot + 4,
        tag(
            "defs",
            {},
            graded(
                "a",
                [
                    [0, top],
                    [0.55, base],
                    [1, shade, 0.25],
                ],
                [0, 6],
                [0, foot],
            ) +
                graded(
                    "b",
                    [
                        [0, top, 0.95],
                        [1, top, 0],
                    ],
                    [0, 0],
                    [0, foot * 0.78],
                ),
        ),
        tag("path", { d: whole, fill: "url(#a)" }),
        path(bright, { fill: "url(#b)" }),
    );
}

const [DAY, NIGHT] = [
    ["#ffffff", "#eaf1fb", "#c3d4ea"],
    ["#6f82b8", "#3f4f82", "#28345e"],
];

export const CLOUDS: Alive = {
    id: "clouds",
    label: "Clouds",
    detail: "Clouds that pass by, the near ones faster than the far ones",
    drawings: {
        "cumulus-light": cloud(NEAR, 276, 118, DAY),
        "cumulus-dark": cloud(NEAR, 276, 118, NIGHT),
        "cloudlet-light": cloud(FAR, 200, 54, DAY),
        "cloudlet-dark": cloud(FAR, 200, 54, NIGHT),
    },
    things: [
        { draw: "cumulus", on: "window", at: "top-start", x: 90, y: 14, size: 96, moves: "passes", strength: 95 },
        { draw: "cloudlet", on: "files", at: "bottom-end", x: 60, y: 130, size: 58, moves: "passes", strength: 80 },
        { draw: "cumulus", on: "files", at: "bottom-start", x: 160, y: 36, size: 120, moves: "passes", strength: 70 },
        { draw: "cloudlet", on: "window", at: "top-end", x: 240, y: 4, size: 44, moves: "passes", strength: 90 },
        { draw: "cloudlet", on: "head", at: "top-end", x: 90, y: 14, size: 46, moves: "passes", strength: 90 },
        { draw: "cumulus", on: "files", at: "end", x: 180, y: -70, size: 74, moves: "passes", strength: 55 },
        { draw: "cloudlet", on: "window", at: "start", x: 30, y: 60, size: 38, moves: "passes", strength: 80 },
    ],
};

/** Birds on their way south, one before all others. */
function flock(): string {
    const throws = dice("birds");
    const drawn = pen();
    for (const [nth, side] of [0, -1, 1, -2, 2, -3, 3, -4].entries()) {
        const back = Math.abs(side) * 27 + throws.between(-4, 4);
        const [x, y] = [214 - back, 72 + side * 13 + throws.between(-3, 3)];
        const [wide, up] = [13 + throws.between(-1.5, 1.5), 4 + (nth % 3) * 2.6];
        drawn
            .move(x - wide, y - up)
            .bend([x - wide * 0.4, y - up - 2.5], x, y)
            .bend([x + wide * 0.4, y - up - 2.5], x + wide, y - up);
    }
    return drawing(
        240,
        124,
        path(drawn, { fill: "none", stroke: "@text", "stroke-width": 2.6, "stroke-linecap": "round", opacity: 0.7 }),
    );
}

export const BIRDS: Alive = {
    id: "birds",
    label: "Birds",
    detail: "A flock on its way, and some that are late",
    drawings: { flock: flock() },
    things: [
        { draw: "flock", on: "files", at: "bottom-end", x: 120, y: 120, size: 92, moves: "passes", strength: 75 },
        { draw: "flock", on: "window", at: "top-start", x: 60, y: 6, size: 50, moves: "passes", strength: 90 },
        { draw: "flock", on: "head", at: "top-end", x: 160, y: 10, size: 44, moves: "passes", strength: 80 },
        { draw: "flock", on: "files", at: "bottom-start", x: 200, y: 40, size: 48, moves: "passes", strength: 60 },
        { draw: "flock", on: "window", at: "bottom-start", x: 20, y: 70, size: 34, moves: "passes", strength: 80 },
    ],
};

/** A hot-air balloon with stripes in two colors, in a box of 110 by 150. */
function balloon(one: string, other: string): string {
    /** The cloth from its top to its mouth, so far to both sides where it is widest. */
    const cloth = (far: number) =>
        pen()
            .move(55, 4)
            .curve([55 + far * 1.32, 4], [55 + far * 1.32, 62], 55 + far * 0.26, 106)
            .line(55 - far * 0.26, 106)
            .curve([55 - far * 1.32, 62], [55 - far * 1.32, 4], 55, 4)
            .close();
    const ropes = pen().move(43, 106).line(47, 127).move(67, 106).line(63, 127).move(55, 106).line(55, 127);
    return drawing(
        110,
        150,
        tag(
            "defs",
            {},
            graded(
                "a",
                [
                    [0, "#ffffff", 0.42],
                    [0.42, "#ffffff", 0],
                    [0.6, "#000000", 0],
                    [1, "#000000", 0.3],
                ],
                [12, 20],
                [98, 74],
            ),
        ),
        path(ropes, { fill: "none", stroke: "#6b4a2f", "stroke-width": 1.2 }),
        ...[51, 38, 24, 9].map((far, nth) => path(cloth(far), { fill: nth % 2 === 0 ? one : other })),
        path(cloth(51), { fill: "url(#a)" }),
        tag("rect", { x: 40, y: 104, width: 30, height: 4, rx: 2, fill: "#6b4a2f" }),
        tag("path", { d: "M45 127h20l-2 15q-.4 3-3 3h-10q-2.600-3-3z", fill: "#a5713f" }),
        tag("path", { d: "M44 126h22v4h-22zM46 135h18", fill: "#6b4a2f", stroke: "#8a5a31", "stroke-width": 1.2 }),
    );
}

export const BALLOONS: Alive = {
    id: "balloons",
    label: "Hot-air balloons",
    detail: "They float, in the theme's colors",
    drawings: {
        "balloon-warm": balloon("@red", "@yellow"),
        "balloon-cool": balloon("@teal", "#ffffff"),
        "balloon-own": balloon("@accent", "@orange"),
    },
    things: [
        { draw: "balloon-warm", on: "files", at: "bottom-end", x: 60, y: 84, size: 148, moves: "floats", strength: 85 },
        {
            draw: "balloon-cool",
            on: "files",
            at: "bottom-end",
            x: 210,
            y: 190,
            size: 78,
            moves: "floats",
            strength: 75,
        },
        { draw: "balloon-own", on: "window", at: "bottom-start", x: 46, y: 40, size: 96, moves: "floats" },
        { draw: "balloon-own", on: "head", at: "top-end", x: 60, y: 6, size: 62, moves: "floats" },
        { draw: "balloon-warm", on: "files", at: "end", x: 44, y: -90, size: 50, moves: "floats", strength: 65 },
        { draw: "balloon-cool", on: "head", at: "top-end", x: 140, y: 14, size: 36, moves: "floats", strength: 90 },
        {
            draw: "balloon-warm",
            on: "window",
            at: "bottom-start",
            x: 140,
            y: 150,
            size: 44,
            moves: "floats",
            strength: 90,
        },
    ],
};

/** A round world of `color` with the light from the upper left, in the middle of a box so `wide`. */
const ball = (id: string, color: string, middle: Point, size: number): readonly [defs: string, drawn: string] => {
    const [x, y] = middle;
    const [lit, dark] = [`${id}l`, `${id}d`];
    const light: Point = [x - size * 0.4, y - size * 0.45];
    return [
        radiant(
            lit,
            [
                [0, "#ffffff", 0.55],
                [0.5, "#ffffff", 0],
            ],
            light,
            size * 1.3,
        ) +
            radiant(
                dark,
                [
                    [0.55, "#0b0820", 0],
                    [1, "#0b0820", 0.62],
                ],
                light,
                size * 1.75,
            ),
        tag("circle", { cx: x, cy: y, r: size, fill: color }) +
            tag("circle", { cx: x, cy: y, r: size, fill: `url(#${lit})` }) +
            tag("circle", { cx: x, cy: y, r: size, fill: `url(#${dark})` }),
    ];
};

/** A world with a ring, which goes behind it and before it. */
function ringed(): string {
    const [defs, drawn] = ball("a", "@orange", [100, 60], 38);
    const half = (sweep: 0 | 1, radius: Point, much: number, wide: number) =>
        tag("path", {
            d: `M${short(100 - radius[0])} 60A${radius[0]} ${radius[1]} 0 0 ${sweep} ${short(100 + radius[0])} 60`,
            fill: "none",
            stroke: "@yellow",
            "stroke-width": wide,
            "stroke-opacity": much,
        });
    const rings = (sweep: 0 | 1) => half(sweep, [76, 17], 0.95, 5) + half(sweep, [64, 13], 0.6, 6);
    return drawing(
        200,
        120,
        tag("defs", {}, defs),
        tag("g", { transform: "rotate(-14 100 60)" }, rings(1) + drawn + rings(0)),
    );
}

/** A small moon with craters. */
function moon(): string {
    const [defs, drawn] = ball("a", "#c9cbdc", [50, 50], 44);
    const craters: readonly (readonly [...Point, size: number])[] = [
        [34, 38, 8],
        [62, 30, 5],
        [58, 60, 10.5],
        [32, 66, 5],
        [76, 52, 4],
        [47, 80, 4],
    ];
    const [holes, rims] = [pen(), pen()];
    for (const [x, y, size] of craters) {
        holes.circle(x, y, size);
        rims.circle(x + 1, y + 1.2, size * 0.86);
    }
    return drawing(
        100,
        100,
        tag("defs", {}, defs),
        drawn,
        path(holes, { fill: "#7f83a6", "fill-opacity": 0.55 }),
        path(rims, { fill: "#a9adc8", "fill-opacity": 0.7 }),
    );
}

/** A world of clouds in bands. */
function banded(): string {
    const [defs, drawn] = ball("a", "#ffffff", [50, 50], 40);
    const bands = [
        ["M14 32q18-6 36-2t38-2v9q-20 5-38 1t-39 3z", "@teal"],
        ["M10 46q20 6 40 1t40 2v8q-20 5-40 0t-40 2z", "@purple"],
        ["M14 66q18 5 36 0t36 0l-6 10q-14-4-28 0t-30 0z", "@blue"],
    ];
    return drawing(
        100,
        100,
        tag("defs", {}, defs + tag("clipPath", { id: "c" }, tag("circle", { cx: 50, cy: 50, r: 40 }))),
        tag("circle", { cx: 50, cy: 50, r: 40, fill: "@teal" }),
        tag("circle", { cx: 50, cy: 50, r: 40, fill: "#ffffff", "fill-opacity": 0.55 }),
        tag(
            "g",
            { "clip-path": "url(#c)" },
            bands.map(([d, fill]) => tag("path", { d, fill, "fill-opacity": 0.7 })).join(""),
        ),
        // Its light and its shadow alone.
        drawn.replace(/^<circle[^>]*>/, ""),
    );
}

/** A star that shines, with its four rays. */
const star = (): string =>
    drawing(
        100,
        100,
        tag("defs", {}, glow("a", "#ffffff", 0.9)),
        tag("circle", { cx: 50, cy: 50, r: 40, fill: "url(#a)", opacity: 0.7 }),
        tag("path", { d: "M50 4q3 43 46 46q-43 3-46 46q-3-43-46-46q43-3 46-46z", fill: "@accent" }),
        tag("circle", { cx: 50, cy: 50, r: 6, fill: "#ffffff" }),
    );

export const WORLDS: Alive = {
    id: "small-worlds",
    label: "Small worlds",
    detail: "Planets that float, a moon with craters, and stars that twinkle",
    drawings: { "world-ring": ringed(), "world-moon": moon(), "world-bands": banded(), "world-star": star() },
    things: [
        { draw: "world-ring", on: "files", at: "bottom-end", x: 50, y: 92, size: 116, moves: "floats", strength: 80 },
        { draw: "world-moon", on: "window", at: "bottom-start", x: 38, y: 44, size: 58, moves: "floats" },
        { draw: "world-star", on: "files", at: "bottom-end", x: 252, y: 196, size: 26, moves: "glows", strength: 90 },
        { draw: "world-bands", on: "head", at: "top-end", x: 60, y: 10, size: 54, moves: "floats" },
        { draw: "world-star", on: "window", at: "bottom-start", x: 142, y: 128, size: 22, moves: "glows" },
        { draw: "world-bands", on: "files", at: "bottom-end", x: 270, y: 96, size: 44, moves: "floats", strength: 70 },
        { draw: "world-star", on: "files", at: "end", x: 60, y: -50, size: 18, moves: "glows", strength: 80 },
        { draw: "world-star", on: "head", at: "top-end", x: 148, y: 16, size: 20, moves: "glows" },
    ],
};
