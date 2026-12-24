// Large soft lights that run into each other, as on the lock screen of a phone. They give glass something to show.

import { dice } from "../chance.ts";
import { behindName, HEAD, type How, type Maker, SCENE, slider } from "./maker.ts";
import { drawing, radiant, short, type Stop, tag } from "./svg.ts";

export const lights: Maker = {
    id: "lights",
    label: "Soft lights",
    detail: "Colors that run into each other",
    uses: ["scene", "head"],
    sliders: [
        slider("many", "How many lights", 2, 12, 6),
        slider("size", "Size of the lights", 0, 100, 50),
        slider("bright", "How bright they are", 10, 80, 38),
        slider("colors", "Colors", 1, 6, 3),
    ],
    draw({ use, seed, values }) {
        const isHead = use === "head";
        const shades = shadesOf(seed, values);
        const defs = shades.map((color, nth) => radiant(`l${nth}`, softly(color))).join("");
        const shapes = (isHead ? inHead(seed, values) : inScene(seed, values)).map(({ x, y, wide, high }, nth) =>
            tag("ellipse", {
                cx: short(x, 0),
                cy: short(y, 0),
                rx: short(wide, 0),
                ry: short(high, 0),
                fill: `url(#l${nth % shades.length})`,
            }),
        );
        if (isHead) return behindName(defs, ...shapes);
        return drawing(SCENE.wide, SCENE.high, tag("defs", {}, defs), ...shapes);
    },
};

/** Where a light is, and how far it reaches. */
interface Light {
    readonly x: number;
    readonly y: number;
    readonly wide: number;
    readonly high: number;
}

/** The colors of the lights: the two of the theme come first, and then others that Glint has. */
function shadesOf(seed: number, { colors, bright }: How["values"]): readonly string[] {
    const others = dice(`${seed} colors`).mixed(["purple", "blue", "teal", "pink", "orange"]);
    return ["accent", "second", ...others].slice(0, colors).map((name) => `@${name}-${bright}`);
}

/** Lights all over the window, each a turn of the golden angle on from the last, so that no place stays empty. */
function inScene(seed: number, { many, size }: How["values"]): readonly Light[] {
    const throws = dice(`${seed} places`);
    const first = throws.between(0, 6.28);
    return Array.from({ length: many }, (_, nth) => {
        const [way, far] = [first + nth * 2.4, Math.sqrt((nth + 0.6) / many)];
        const reach = (300 + size * 6) * throws.between(0.8, 1.25);
        return {
            x: SCENE.wide / 2 + Math.cos(way) * far * 820,
            y: SCENE.high / 2 + Math.sin(way) * far * 540,
            wide: reach,
            high: reach * throws.between(0.7, 0.95),
        };
    });
}

/** Lights along the head, some over its top and some under its foot. */
function inHead(seed: number, { many, size }: How["values"]): readonly Light[] {
    const throws = dice(`${seed} places`);
    const between = (HEAD.wide - HEAD.from) / many;
    return Array.from({ length: many }, (_, nth) => ({
        x: HEAD.from + between * (nth + throws.between(0.3, 1.1)),
        y: nth % 2 === 0 ? throws.between(-20, 40) : throws.between(60, 120),
        wide: (150 + size * 3.2) * throws.between(0.8, 1.25),
        high: (60 + size * 0.9) * throws.between(0.8, 1.25),
    }));
}

/** How much of a light there is, from its middle to its edge. It ends as softly as it begins, so that no ring is seen. */
const MUCH = [1, 0.93, 0.75, 0.5, 0.25, 0.07, 0];

const softly = (color: string): readonly Stop[] => MUCH.map((much, nth) => [nth / (MUCH.length - 1), color, much]);
