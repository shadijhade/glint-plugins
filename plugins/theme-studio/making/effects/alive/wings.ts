// What goes through a window on wings or on rails: butterflies, paper planes, and a train at night.

import { drawing, glow, graded, tag } from "../../drawn/svg.ts";
import type { Alive } from "../living.ts";

/** A butterfly from above, in a box of 120 by 100. */
function butterfly(color: string, other: string): string {
    const [upper, lower] = [
        "M60 46C50 18 26 2 10 8C-2 14 6 46 30 54C42 58 54 56 60 50Z",
        "M59 52C42 54 24 62 20 76C18 92 38 98 48 84C54 76 58 64 60 54Z",
    ];
    const spots = "M22 20a6 6 0 1 0 .1 0zM36 32a4.500 4.500 0 1 0 .1 0zM36 74a5 5 0 1 0 .1 0z";
    const half =
        tag("path", { d: lower, fill: other }) +
        tag("path", { d: upper, fill: "url(#a)" }) +
        tag("path", {
            d: `${upper}${lower}`,
            fill: "none",
            stroke: "#1c1826",
            "stroke-width": 3,
            "stroke-opacity": 0.75,
        }) +
        tag("path", { d: spots, fill: "#ffffff", "fill-opacity": 0.85 });
    return drawing(
        120,
        100,
        tag(
            "defs",
            {},
            graded(
                "a",
                [
                    [0, other],
                    [0.75, color],
                ],
                [60, 50],
                [8, 12],
            ),
        ),
        tag("g", {}, half),
        tag("g", { transform: "matrix(-1 0 0 1 120 0)" }, half),
        tag("path", {
            d: "M60 40C52 22 46 16 40 14M60 40C68 22 74 16 80 14",
            fill: "none",
            stroke: "#1c1826",
            "stroke-width": 1.8,
        }),
        tag("path", { d: "M60 36q5 2 4 12q0 22-4 32q-4-10-4-32q-1-10 4-12z", fill: "#1c1826" }),
    );
}

export const BUTTERFLIES: Alive = {
    id: "butterflies",
    label: "Butterflies",
    detail: "A few of them, in the theme's colors",
    drawings: { "wings-own": butterfly("@accent", "@second"), "wings-warm": butterfly("@orange", "@yellow") },
    things: [
        {
            draw: "wings-own",
            on: "files",
            at: "bottom-end",
            x: 70,
            y: 96,
            size: 78,
            moves: "floats",
            strength: 90,
            turn: 18,
        },
        { draw: "wings-warm", on: "window", at: "bottom-start", x: 52, y: 56, size: 52, moves: "floats", turn: -22 },
        {
            draw: "wings-warm",
            on: "files",
            at: "bottom-end",
            x: 196,
            y: 172,
            size: 42,
            moves: "drifts",
            strength: 85,
            turn: -30,
        },
        { draw: "wings-own", on: "head", at: "top-end", x: 72, y: 14, size: 46, moves: "floats", turn: -14 },
        { draw: "wings-own", on: "window", at: "bottom-start", x: 142, y: 130, size: 30, moves: "drifts", turn: 32 },
        { draw: "wings-own", on: "files", at: "end", x: 52, y: -60, size: 28, moves: "drifts", strength: 75, turn: 40 },
        { draw: "wings-warm", on: "head", at: "top-end", x: 150, y: 22, size: 28, moves: "drifts", turn: 24 },
    ],
};

/** A plane folded from paper, on its way to the right, with the line that it leaves. */
const plane = (): string =>
    drawing(
        300,
        100,
        tag("path", {
            d: "M6 78C40 92 66 60 50 44S14 50 40 66S120 74 176 58",
            fill: "none",
            stroke: "@accent",
            "stroke-width": 2.6,
            "stroke-dasharray": "1 9",
            "stroke-linecap": "round",
            "stroke-opacity": 0.75,
        }),
        tag("path", { d: "M292 18L188 44L218 58Z", fill: "#ffffff" }),
        tag("path", { d: "M292 18L218 58L222 86Z", fill: "#b9c4d8" }),
        tag("path", { d: "M292 18L222 86L238 66Z", fill: "#8e9bb4" }),
        tag("path", { d: "M292 18L238 66L262 76Z", fill: "#e6ecf6" }),
        tag("path", {
            d: "M292 18L188 44L218 58L222 86L238 66L262 76Z",
            fill: "none",
            stroke: "#5b6780",
            "stroke-width": 1.4,
            "stroke-linejoin": "round",
            "stroke-opacity": 0.55,
        }),
    );

export const PLANES: Alive = {
    id: "paper-planes",
    label: "Paper planes",
    detail: "Folded from paper, and on their way across the window",
    drawings: { "paper-plane": plane() },
    things: [
        { draw: "paper-plane", on: "files", at: "bottom-end", x: 70, y: 110, size: 74, moves: "passes", strength: 90 },
        { draw: "paper-plane", on: "window", at: "top-start", x: 30, y: 6, size: 38, moves: "passes" },
        {
            draw: "paper-plane",
            on: "files",
            at: "bottom-start",
            x: 240,
            y: 190,
            size: 46,
            moves: "passes",
            strength: 75,
            flip: true,
        },
        { draw: "paper-plane", on: "head", at: "top-end", x: 110, y: 14, size: 40, moves: "passes" },
        { draw: "paper-plane", on: "window", at: "bottom-start", x: 10, y: 80, size: 34, moves: "passes", flip: true },
    ],
};

/** A little train with its lights on: an engine that looks to the right, and three wagons. */
function train(): string {
    const wheels = (all: readonly number[], size: number) =>
        all
            .map((x) => {
                return (
                    tag("circle", { cx: x, cy: 92 - size, r: size, fill: "#2b2f3d" }) +
                    tag("circle", { cx: x, cy: 92 - size, r: size * 0.45, fill: "#8d94a8" })
                );
            })
            .join("");
    const wagon = (x: number, color: string) => {
        const windows = [0, 1, 2, 3].map((nth) => {
            return tag("rect", { x: x + 14 + nth * 29, y: 42, width: 20, height: 18, rx: 3, fill: "url(#w)" });
        });
        return (
            tag("path", { d: `M${x - 12} 78h14`, stroke: "#2b2f3d", "stroke-width": 4 }) +
            tag("path", { d: `M${x + 2} 32q0-8 8-8h110q8 0 8 8z`, fill: "#3a3f52" }) +
            tag("rect", { x, y: 32, width: 130, height: 50, rx: 4, fill: color }) +
            tag("rect", { x, y: 66, width: 130, height: 4, fill: "#ffffff", "fill-opacity": 0.55 }) +
            windows.join("") +
            wheels([x + 24, x + 46, x + 86, x + 108], 9)
        );
    };
    const engine =
        tag("path", { d: "M438 78h14", stroke: "#2b2f3d", "stroke-width": 4 }) +
        // The house of the driver, the boiler, the chimney and the dome.
        tag("path", { d: "M446 24h52v8h-4v50h-44V32h-4z", fill: "@red" }) +
        tag("rect", { x: 442, y: 19, width: 60, height: 7, rx: 3, fill: "#3a3f52" }) +
        tag("rect", { x: 458, y: 36, width: 26, height: 20, rx: 3, fill: "url(#w)" }) +
        tag("path", { d: "M494 42h72q12 0 12 16t-12 18h-72z", fill: "#3a3f52" }) +
        tag("path", { d: "M514 42h5v34h-5zM542 42h5v34h-5z", fill: "@yellow" }) +
        tag("path", { d: "M520 42q0-12 10-12t10 12zM552 42l-4-22h22l-4 22z", fill: "#3a3f52" }) +
        tag("rect", { x: 545, y: 16, width: 28, height: 6, rx: 2, fill: "@red" }) +
        tag("path", { d: "M446 74h134l12 14h-20l-6-6H446z", fill: "@red" }) +
        wheels([466, 494, 522], 12) +
        wheels([550, 570], 8) +
        tag("circle", { cx: 580, cy: 52, r: 5.5, fill: "#fff3c4" }) +
        // The light before it.
        tag("path", { d: "M582 48L690 26V86L582 57Z", fill: "url(#l)" });
    const steam = [
        [560, 6, 7, 0.75],
        [538, 0, 11, 0.55],
        [508, -4, 14, 0.38],
        [470, -4, 16, 0.22],
    ].map(([x, y, size, much]) => tag("circle", { cx: x, cy: y + 12, r: size, fill: "#ffffff", "fill-opacity": much }));
    return drawing(
        700,
        96,
        tag(
            "defs",
            {},
            graded("w", [
                [0, "#fff2b8"],
                [1, "#ffc857"],
            ]) +
                graded(
                    "l",
                    [
                        [0, "#ffe9a0", 0.6],
                        [1, "#ffe9a0", 0],
                    ],
                    [582, 52],
                    [690, 52],
                ) +
                glow("g", "#ffd76a", 0.5),
        ),
        ...steam,
        wagon(14, "@teal"),
        wagon(158, "@blue"),
        wagon(302, "@teal"),
        engine,
        tag("ellipse", { cx: 230, cy: 52, rx: 230, ry: 44, fill: "url(#g)", opacity: 0.35 }),
    );
}

export const TRAIN: Alive = {
    id: "little-train",
    label: "The little train",
    detail: "It goes by along the folder's header, with its lights on",
    drawings: { "night-train": train() },
    things: [
        { draw: "night-train", on: "head", at: "bottom-end", x: 40, y: 0, size: 38, moves: "passes" },
        { draw: "night-train", on: "window", at: "bottom-start", x: -110, y: 0, size: 30, moves: "passes" },
        { draw: "night-train", on: "files", at: "bottom-start", x: 120, y: 0, size: 54, moves: "passes" },
    ],
};
