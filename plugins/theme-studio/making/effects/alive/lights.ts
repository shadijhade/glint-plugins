// Lights that come and go: fireflies, the glow of a fire, lanterns that rise, and the northern lights.

import { dice } from "../../chance.ts";
import { drawing, glow, graded, path, pen, radiant, short, tag } from "../../drawn/svg.ts";
import type { Alive } from "../living.ts";

/** One round light in a box of 100. */
const spot = (heart: string, color: string, much: number): string =>
    drawing(
        100,
        100,
        tag(
            "defs",
            {},
            radiant("a", [
                [0, heart, 0.95],
                [0.1, heart, 0.8],
                [0.22, color, much * 0.55],
                [0.5, color, much * 0.16],
                [1, color, 0],
            ]),
        ),
        tag("circle", { cx: 50, cy: 50, r: 50, fill: "url(#a)" }),
    );

export const FIREFLIES: Alive = {
    id: "fireflies",
    label: "Fireflies",
    detail: "Small lights that come and go, each in its own time",
    drawings: {
        "firefly-light": spot("#ffffff", "@accent", 0.9),
        "firefly-dark": spot("#fffbe0", "#ffd84a", 1),
    },
    things: [
        { draw: "firefly", on: "window", at: "bottom-start", x: 34, y: 74, size: 46, moves: "glows" },
        { draw: "firefly", on: "files", at: "bottom-end", x: 96, y: 120, size: 52, moves: "glows", strength: 85 },
        { draw: "firefly", on: "window", at: "bottom-start", x: 150, y: 168, size: 34, moves: "glows" },
        { draw: "firefly", on: "files", at: "bottom-end", x: 238, y: 74, size: 36, moves: "glows", strength: 80 },
        { draw: "firefly", on: "head", at: "top-end", x: 64, y: 18, size: 40, moves: "glows", strength: 90 },
        { draw: "firefly", on: "files", at: "bottom-end", x: 170, y: 236, size: 28, moves: "glows", strength: 80 },
        { draw: "firefly", on: "window", at: "start", x: 88, y: 60, size: 26, moves: "glows" },
        { draw: "firefly", on: "files", at: "end", x: 60, y: -40, size: 32, moves: "glows", strength: 70 },
        {
            draw: "firefly",
            on: "files",
            at: "bottom",
            x: -60,
            y: 90,
            size: 42,
            moves: "glows",
            strength: 60,
            room: 700,
        },
    ],
};

/** The light of a fire that burns under the window's lower edge. */
function hearth(): string {
    const lights = [
        { x: 800, wide: 820, high: 330, id: "a", color: "#ff6a1f", much: 0.5 },
        { x: 620, wide: 420, high: 230, id: "b", color: "#ff9a2e", much: 0.5 },
        { x: 1010, wide: 360, high: 190, id: "c", color: "#ffc24a", much: 0.42 },
    ];
    return drawing(
        1600,
        340,
        tag("defs", {}, lights.map(({ id, color, much }) => glow(id, color, much)).join("")),
        ...lights.map(({ x, wide, high, id }) =>
            tag("ellipse", { cx: x, cy: 340, rx: wide, ry: high, fill: `url(#${id})` }),
        ),
    );
}

/** Sparks that are carried up. */
function embers(): string {
    const throws = dice("embers");
    const [small, large] = [pen(), pen()];
    for (let nth = 0; nth < 26; nth += 1) {
        // The higher they are, the fewer there are.
        const [x, y] = [throws.between(10, 590), 300 - throws.next() ** 1.7 * 290];
        if (throws.does(0.3)) large.circle(x, y, throws.between(2.2, 3.4));
        else small.circle(x, y, throws.between(0.9, 1.9));
    }
    return drawing(600, 300, path(small, { fill: "#ff8a2e", "fill-opacity": 0.85 }), path(large, { fill: "#ffc861" }));
}

export const FIRELIGHT: Alive = {
    id: "firelight",
    label: "Firelight",
    detail: "The glow of a fire under the window, and sparks over it",
    drawings: { hearth: hearth(), embers: embers() },
    things: [
        { draw: "hearth", on: "window", at: "bottom", x: 0, y: -30, size: 300, moves: "glows" },
        { draw: "embers", on: "window", at: "bottom-start", x: -40, y: 10, size: 210, moves: "floats" },
        { draw: "hearth", on: "files", at: "bottom", x: 60, y: -40, size: 260, moves: "glows", strength: 60 },
        { draw: "embers", on: "files", at: "bottom-end", x: 10, y: 20, size: 240, moves: "floats", strength: 70 },
        { draw: "hearth", on: "window", at: "bottom-start", x: -500, y: -40, size: 236, moves: "glows", strength: 80 },
    ],
};

/** A paper lantern, lit from below, in a box of 100 by 130. */
function lantern(): string {
    const paper = pen()
        .move(33, 88)
        .curve([24, 66], [20, 44], 26, 30)
        .curve([32, 16], [68, 16], 74, 30)
        .curve([80, 44], [76, 66], 67, 88)
        .bend([50, 94], 33, 88)
        .close();
    const folds = pen().move(42, 90).curve([36, 66], [34, 42], 38, 21).move(58, 90).curve([64, 66], [66, 42], 62, 21);
    return drawing(
        100,
        130,
        tag(
            "defs",
            {},
            glow("a", "#ffa040", 0.6) +
                graded("b", [
                    [0, "#e8622a"],
                    [0.45, "#ff9a3c"],
                    [1, "#ffe9a8"],
                ]),
        ),
        tag("ellipse", { cx: 50, cy: 68, rx: 50, ry: 62, fill: "url(#a)" }),
        path(paper, { fill: "url(#b)" }),
        path(folds, { fill: "none", stroke: "#b8431a", "stroke-opacity": 0.35, "stroke-width": 1.4 }),
        tag("ellipse", { cx: 50, cy: 89, rx: 16.5, ry: 3.2, fill: "#fffbe6" }),
    );
}

export const LANTERNS: Alive = {
    id: "lanterns",
    label: "Sky lanterns",
    detail: "Paper lanterns that rise, near ones and far ones",
    drawings: { lantern: lantern() },
    things: [
        { draw: "lantern", on: "files", at: "bottom-end", x: 60, y: 90, size: 104, moves: "floats", strength: 85 },
        { draw: "lantern", on: "window", at: "bottom-start", x: 44, y: 46, size: 72, moves: "floats" },
        { draw: "lantern", on: "files", at: "bottom-end", x: 196, y: 190, size: 62, moves: "floats", strength: 75 },
        { draw: "lantern", on: "head", at: "top-end", x: 72, y: 8, size: 50, moves: "floats" },
        { draw: "lantern", on: "window", at: "bottom-start", x: 152, y: 128, size: 40, moves: "floats", strength: 90 },
        { draw: "lantern", on: "files", at: "end", x: 40, y: -30, size: 36, moves: "floats", strength: 70 },
        { draw: "lantern", on: "files", at: "bottom-end", x: 300, y: 70, size: 34, moves: "floats", strength: 65 },
        { draw: "lantern", on: "window", at: "top-start", x: 118, y: 6, size: 24, moves: "floats", strength: 80 },
        { draw: "lantern", on: "head", at: "top-end", x: 168, y: 26, size: 26, moves: "floats", strength: 80 },
    ],
};

/** One curtain of light: rays side by side, each bright at its foot and gone at its top. */
function curtain(seed: string, color: string, id: string): string {
    const throws = dice(seed);
    const [first, second, third] = [throws.between(0, 6), throws.between(0, 6), throws.between(0, 6)];
    const footAt = (x: number) => 300 + Math.sin(x / 210 + first) * 58 + Math.sin(x / 83 + second) * 22;
    const rays = Array.from({ length: 80 }, (_, nth) => {
        const x = nth * 20;
        // Each leans so that its foot ends where the next one begins.
        const lean = (Math.atan2(footAt(x + 20) - footAt(x), 20) * 180) / Math.PI;
        const long = 150 + Math.sin(x / 57 + third) * 46 + throws.between(0, 70);
        // It is thin at both ends, and in folds between them.
        const ends = Math.sin((Math.PI * (nth + 0.5)) / 80) ** 0.7;
        const much = ends * (0.5 + 0.34 * Math.sin(x / 71 + second) + throws.between(-0.06, 0.06));
        return tag("rect", {
            y: short(-long, 0),
            width: 21,
            height: short(long, 0),
            transform: `translate(${x} ${short(footAt(x))})skewY(${short(lean)})`,
            opacity: short(Math.max(0.04, much), 2),
        });
    });
    const light = graded(id, [
        [0, color, 0],
        [0.6, color, 0.34],
        [0.93, color, 0.9],
        [1, color, 0],
    ]);
    return light + tag("g", { fill: `url(#${id})` }, rays.join(""));
}

export const AURORA: Alive = {
    id: "northern-lights",
    label: "Northern lights",
    detail: "Curtains of light that wander over the sky",
    drawings: {
        "polar-near": drawing(1600, 400, curtain("near", "@teal", "a")),
        "polar-far": drawing(1600, 400, curtain("far", "@purple", "a")),
    },
    things: [
        { draw: "polar-near", on: "window", at: "top", x: 0, y: -40, size: 400, moves: "drifts", strength: 80 },
        { draw: "polar-far", on: "window", at: "top", x: 90, y: -90, size: 440, moves: "glows", strength: 80 },
        { draw: "polar-near", on: "files", at: "bottom", x: 0, y: -10, size: 300, moves: "drifts", strength: 30 },
        { draw: "polar-far", on: "head", at: "top", x: 0, y: -170, size: 340, moves: "glows", strength: 60 },
    ],
};
