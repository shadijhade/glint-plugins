// What lives under water: fish that swim by over their plants, and jellyfish.

import { dice } from "../../chance.ts";
import { drawing, glow, graded, path, pen, radiant, tag } from "../../drawn/svg.ts";
import type { Alive } from "../living.ts";

/** One fish with stripes, which looks to the right, in a box of 140 by 90. */
function striped(): string {
    const body = "M14 45C34 12 82 8 112 30Q124 38 128 46Q122 56 110 62C80 82 34 78 14 45Z";
    return drawing(
        140,
        90,
        tag(
            "defs",
            {},
            graded("a", [
                [0, "@orange"],
                [1, "@red"],
            ]) + tag("clipPath", { id: "c" }, tag("path", { d: body })),
        ),
        // The fins, and the tail behind them.
        tag("path", { d: "M24 45L2 22Q10 45 2 70Z", fill: "@orange" }),
        tag("path", { d: "M48 20Q62-2 92 10L88 24ZM56 72Q64 90 84 84L82 70Z", fill: "@red" }),
        tag("path", { d: body, fill: "url(#a)" }),
        tag(
            "g",
            { "clip-path": "url(#c)" },
            tag("path", {
                d: "M34 4h11q-8 40 0 84h-11q-8-44 0-84zM72 4h13q8 42 0 84h-13q8-42 0-84z",
                fill: "#ffffff",
            }) + tag("path", { d: "M10 60q50 26 120-6v40H10z", fill: "#000000", "fill-opacity": 0.12 }),
        ),
        tag("path", { d: "M62 48q14-3 18 8q-10 9-20 2z", fill: "@orange" }),
        tag("circle", { cx: 106, cy: 38, r: 6.5, fill: "#ffffff" }),
        tag("circle", { cx: 107.5, cy: 38, r: 3.6, fill: "#1b1f2b" }),
        tag("circle", { cx: 109, cy: 36.5, r: 1.2, fill: "#ffffff" }),
        tag("path", {
            d: "M118 53q4 .5 7-2",
            fill: "none",
            stroke: "#1b1f2b",
            "stroke-opacity": 0.5,
            "stroke-width": 1.6,
        }),
    );
}

/** Some small ones that stay together. */
function shoal(): string {
    const throws = dice("shoal");
    const [bodies, eyes] = [pen(), pen()];
    for (const [x, y] of [
        [150, 40],
        [122, 20],
        [116, 58],
        [84, 38],
        [78, 74],
        [52, 18],
        [40, 54],
    ]) {
        const size = throws.between(0.85, 1.1);
        const at = (across: number, down: number) => [x + across * size, y + down * size] as const;
        bodies
            .move(...at(16, 0))
            .bend(at(4, -9), ...at(-10, -1))
            .line(...at(-19, -7))
            .bend(at(-15, 0), ...at(-19, 7))
            .line(...at(-10, 1))
            .bend(at(4, 9), ...at(16, 0))
            .close();
        eyes.circle(...at(9, -1), 1.3);
    }
    return drawing(180, 92, path(bodies, { fill: "@teal" }), path(eyes, { fill: "#10131c" }));
}

/** Bubbles on their way up, the largest at the top. */
function bubbles(): string {
    const all = [
        [24, 14, 11],
        [42, 40, 7.5],
        [20, 58, 5],
        [37, 78, 6],
        [25, 98, 3.5],
        [36, 114, 2.5],
    ];
    const [rounds, lights] = [pen(), pen()];
    for (const [x, y, size] of all) {
        rounds.circle(x, y + 2, size);
        lights.circle(x - size * 0.35, y + 2 - size * 0.35, size * 0.22);
    }
    return drawing(
        60,
        122,
        path(rounds, {
            fill: "@blue",
            "fill-opacity": 0.14,
            stroke: "@blue",
            "stroke-opacity": 0.75,
            "stroke-width": 1.5,
        }),
        path(lights, { fill: "#ffffff", "fill-opacity": 0.9 }),
    );
}

/** Plants on the ground, with their leaves to both sides. */
function plants(): string {
    const stems = [
        { x: 40, high: 150, lean: 16, color: "@green" },
        { x: 74, high: 108, lean: -12, color: "@teal" },
        { x: 20, high: 84, lean: -10, color: "@teal" },
        { x: 104, high: 74, lean: 10, color: "@green" },
        { x: 128, high: 44, lean: 6, color: "@teal" },
    ];
    const drawn = stems.map(({ x, high, lean, color }) => {
        const leaf = pen();
        const count = Math.round(high / 13);
        for (let nth = 0; nth <= count; nth += 1) {
            const far = nth / count;
            // It bends one way and back, and its leaves are shorter toward its top.
            const [stemX, stemY] = [x + Math.sin(far * 4.4) * lean, 168 - far * high];
            const long = 21 * (1 - far * 0.55);
            for (const side of nth === count ? [0] : [-1, 1]) {
                const [tipX, tipY] = [stemX + side * long, stemY - (side === 0 ? 16 : 11)];
                leaf.move(stemX - 1.6, stemY)
                    .bend([stemX + side * long * 0.35 - 3, stemY - 11], tipX, tipY)
                    .bend([stemX + side * long * 0.6 + 3, stemY + 1], stemX + 1.6, stemY + 3)
                    .close();
            }
        }
        return path(leaf, { fill: color });
    });
    return drawing(150, 170, ...drawn);
}

export const AQUARIUM: Alive = {
    id: "aquarium",
    label: "Aquarium",
    detail: "Fish that swim by, both ways, with plants and bubbles",
    drawings: { "fish-striped": striped(), "fish-shoal": shoal(), "fish-bubbles": bubbles(), "fish-plants": plants() },
    things: [
        { draw: "fish-striped", on: "files", at: "bottom-end", x: 150, y: 96, size: 58, moves: "passes", strength: 90 },
        { draw: "fish-plants", on: "files", at: "bottom-end", x: 6, y: -4, size: 176, moves: "still", strength: 75 },
        {
            draw: "fish-shoal",
            on: "files",
            at: "bottom-start",
            x: 260,
            y: 168,
            size: 66,
            moves: "passes",
            flip: true,
            strength: 75,
        },
        { draw: "fish-bubbles", on: "files", at: "bottom-end", x: 124, y: 40, size: 96, moves: "floats", strength: 80 },
        {
            draw: "fish-plants",
            on: "sidebar",
            at: "bottom-start",
            x: 4,
            y: -4,
            size: 128,
            moves: "still",
            strength: 85,
            keepsClear: true,
        },
        { draw: "fish-striped", on: "window", at: "bottom-start", x: 90, y: 72, size: 32, moves: "passes", flip: true },
        { draw: "fish-shoal", on: "head", at: "top-end", x: 120, y: 16, size: 36, moves: "passes", strength: 85 },
        {
            draw: "fish-bubbles",
            on: "window",
            at: "bottom-start",
            x: 130,
            y: 60,
            size: 68,
            moves: "floats",
            strength: 85,
        },
        {
            draw: "fish-striped",
            on: "files",
            at: "end",
            x: 80,
            y: -80,
            size: 34,
            moves: "passes",
            flip: true,
            strength: 65,
        },
    ],
};

/** A jellyfish that shines from within, in a box of 120 by 190. */
function jelly(color: string, other: string): string {
    const arms = [
        "M40 72C32 98 50 112 38 138S46 170 36 186",
        "M52 76C48 104 62 118 54 146S62 172 56 188",
        "M68 76C74 102 60 122 70 146S62 170 72 184",
        "M80 72C90 96 72 114 84 136S78 164 88 178",
    ].join("");
    const frills =
        "M46 74C40 92 54 104 46 122S56 144 50 156C62 142 52 128 60 112S56 88 60 74ZM74 74C80 92 66 104 74 122S64 140 70 150C60 138 68 124 60 108S64 88 60 74Z";
    return drawing(
        120,
        190,
        tag(
            "defs",
            {},
            glow("a", color, 0.55) +
                graded("b", [
                    [0, other, 0.95],
                    [0.7, color, 0.75],
                    [1, color, 0.45],
                ]) +
                radiant("c", [
                    [0, "#ffffff", 0.85],
                    [1, "#ffffff", 0],
                ]),
        ),
        tag("ellipse", { cx: 60, cy: 56, rx: 60, ry: 56, fill: "url(#a)" }),
        tag("path", {
            d: arms,
            fill: "none",
            stroke: other,
            "stroke-width": 1.8,
            "stroke-opacity": 0.75,
            "stroke-linecap": "round",
        }),
        tag("path", { d: frills, fill: color, "fill-opacity": 0.5 }),
        tag("path", {
            d: "M20 70C16 34 36 14 60 14S104 34 100 70Q95 78 88 71Q81 80 74 72Q67 81 60 73Q53 81 46 72Q39 80 32 71Q25 78 20 70Z",
            fill: "url(#b)",
        }),
        tag("ellipse", { cx: 60, cy: 48, rx: 24, ry: 20, fill: other, "fill-opacity": 0.35 }),
        tag("ellipse", { cx: 47, cy: 32, rx: 17, ry: 10, fill: "url(#c)", transform: "rotate(-24 47 32)" }),
    );
}

export const JELLYFISH: Alive = {
    id: "jellyfish",
    label: "Jellyfish",
    detail: "They float, and shine from within",
    drawings: { "jelly-pink": jelly("@pink", "@purple"), "jelly-blue": jelly("@blue", "@teal") },
    things: [
        { draw: "jelly-pink", on: "files", at: "bottom-end", x: 60, y: 70, size: 190, moves: "floats", strength: 85 },
        { draw: "jelly-blue", on: "window", at: "bottom-start", x: 44, y: 30, size: 124, moves: "floats" },
        { draw: "jelly-blue", on: "files", at: "bottom-end", x: 210, y: 170, size: 96, moves: "floats", strength: 75 },
        { draw: "jelly-pink", on: "head", at: "top-end", x: 64, y: 4, size: 74, moves: "floats" },
        { draw: "jelly-pink", on: "window", at: "bottom-start", x: 138, y: 134, size: 58, moves: "glows" },
        { draw: "jelly-blue", on: "files", at: "bottom-end", x: 300, y: 70, size: 60, moves: "glows", strength: 65 },
        { draw: "jelly-blue", on: "head", at: "top-end", x: 134, y: 14, size: 40, moves: "floats", strength: 85 },
    ],
};
