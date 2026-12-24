// Reeds by a lake in the evening: blades in the wind, some with brown heads, the light on the water, and fireflies.

import { type Dice, dice } from "../chance.ts";
import { behindName, HEAD, type How, type Maker, SCENE, slider } from "./maker.ts";
import { along, field } from "./noise.ts";
import { drawing, glow, path, type Pen, pen, type Point, tag } from "./svg.ts";

export const reeds: Maker = {
    id: "reeds",
    label: "Reeds",
    detail: "Tall grass by a lake, with fireflies",
    uses: ["scene", "head"],
    sliders: [
        slider("blades", "Blades", 10, 100, 55),
        slider("height", "Height", 10, 100, 55),
        slider("wind", "Wind", -100, 100, 35),
        slider("heads", "Bulrushes", 0, 20, 7),
        slider("lights", "Fireflies", 0, 40, 14),
    ],
    draw: (how) => (how.use === "head" ? head(how) : scene(how)),
};

/** The rows of blades from the farthest to the nearest: how high they are, how broad, and in which colors. */
const ROWS = [
    { tall: 1, broad: 0.55, colors: ["@accent-14", "@accent-18"], many: 0.9 },
    { tall: 0.86, broad: 0.8, colors: ["@accent-26", "@second-24"], many: 0.75 },
    { tall: 0.66, broad: 1.15, colors: ["@accent-44", "@accent-36", "@second-42"], many: 0.6 },
] as const;

/** Where the blades grow, and what they are like. */
interface Shore {
    /** Where they begin, and where they end. */
    from: number;
    wide: number;
    foot: number;
    /** How high the highest are, and how broad. */
    tall: number;
    broad: number;
    many: number;
    /** How high they are at a place, from 0 to 1. */
    rise(x: number): number;
}

function scene({ seed, values }: How): string {
    const clumps = field(dice(`${seed} clumps`));
    const shore: Shore = {
        from: 0,
        wide: SCENE.wide,
        foot: SCENE.high + 20,
        tall: 260 + values.height * 6.6,
        broad: 15,
        many: values.blades * 1.6,
        rise: (x) => 0.36 + 0.64 * along(x, 500, 1500) + clumps(x / 210, 0.5) * 0.3,
    };
    const throws = dice(`${seed} evening`);
    const moon = { cx: throws.between(980, 1240), cy: throws.between(330, 420), r: 120, fill: "@second-46" };
    const places = (): Point => [throws.between(120, 1580), throws.between(330, 900)];
    return drawing(
        SCENE.wide,
        SCENE.high,
        tag("defs", {}, GLOW),
        tag("circle", moon),
        lake(dice(`${seed} water`), moon.cx),
        ...rowsOf(seed, values, shore),
        fireflies(dice(`${seed} lights`), values.lights, 1, places),
    );
}

function head({ seed, values }: How): string {
    const clumps = field(dice(`${seed} clumps`));
    const shore: Shore = {
        from: HEAD.from,
        wide: HEAD.wide,
        foot: HEAD.high + 4,
        tall: 50 + values.height * 0.75,
        broad: 5,
        many: values.blades * 1.25,
        rise: (x) => 0.3 + 0.7 * along(x, 900, 1900) + clumps(x / 90, 0.5) * 0.35,
    };
    const throws = dice(`${seed} lights`);
    const places = (): Point => [throws.between(1100, 1980), throws.between(12, 80)];
    return behindName(GLOW, ...rowsOf(seed, values, shore), fireflies(throws, values.lights, 0.42, places));
}

/** The light round a firefly. */
const GLOW = glow("g", "@second", 0.65);

/** All rows, with bulrushes in the middle one. */
function rowsOf(seed: number, values: How["values"], shore: Shore): string[] {
    const gust = field(dice(`${seed} wind`));
    const { from, wide, foot, tall, broad, many, rise } = shore;
    return ROWS.map((row, nth) => {
        const throws = dice(`${seed} blades ${nth}`);
        const colors = row.colors.map(() => pen());
        for (let blade = 0; blade < many * row.many; blade += 1) {
            // Each blade has its place whatever the slider says: more of them stand between those that are there.
            const x = throws.between(from - 40, wide + 40);
            const [size, aside, color] = [
                throws.between(0.55, 1.05),
                throws.bell(),
                throws.whole(0, colors.length - 1),
            ];
            const high = tall * row.tall * rise(x) * size;
            const lean = high * (values.wind * 0.0042 * (1 + gust((x / wide) * 5, nth) * 0.6) + aside * 0.09);
            bladeOf(colors[color], [x, foot], lean, high, broad * row.broad * (0.6 + size * 0.5));
        }
        const blades = colors.map((lines, at) => path(lines, { fill: row.colors[at] })).join("");
        return nth === 1 ? bulrushes(dice(`${seed} bulrushes`), values, shore) + blades : blades;
    });
}

/** A blade from its foot to its tip, which the wind has taken to the side. */
function bladeOf(lines: Pen, [x, y]: Point, lean: number, high: number, broad: number) {
    const [tipX, tipY] = [x + lean, y - high];
    const [bendX, bendY] = [x + lean * 0.12, y - high * 0.62];
    lines
        .move(x - broad / 2, y)
        .bend([bendX - broad * 0.62, bendY], tipX, tipY)
        .bend([bendX + broad * 0.62, bendY + broad * 0.4], x + broad / 2, y)
        .close();
}

/** Stalks with a thick brown head, and a thin end over it. */
function bulrushes(throws: Dice, { wind, heads }: How["values"], shore: Shore): string {
    const { from, wide, foot, tall, broad, rise } = shore;
    const [stalks, tops] = [pen(), pen()];
    for (let nth = 0; nth < heads; nth += 1) {
        const x = from + (0.12 + throws.next() ** 0.6 * 0.88) * (wide - from);
        const high = tall * throws.between(0.86, 1.12) * Math.max(0.5, rise(x));
        const lean = high * (wind * 0.0016 + throws.between(-0.05, 0.05));
        const [topX, topY] = [x + lean, foot - high];
        const [bendX, bendY] = [x + lean * 0.2, foot - high * 0.6];
        stalks.move(x, foot).bend([bendX, bendY], topX, topY);
        // The head lies on the stalk, a little under its end.
        const long = Math.hypot(topX - bendX, topY - bendY);
        const [toX, toY] = [(topX - bendX) / long, (topY - bendY) / long];
        const [low, end] = [broad * 6.5, broad * 1.9];
        tops.move(topX - toX * low, topY - toY * low).line(topX - toX * end, topY - toY * end);
    }
    const look = { fill: "none", "stroke-linecap": "round" };
    return (
        path(stalks, { ...look, stroke: "@accent-32", "stroke-width": broad * 0.28 }) +
        path(tops, { ...look, stroke: "@folder-62", "stroke-width": broad * 1.35 })
    );
}

/** Where the lake ends and the hills behind it begin. */
const HORIZON = 600;

/** Low hills behind the lake, and the light of the moon on the water. */
function lake(throws: Dice, moonX: number): string {
    const land = field(throws, 32, 1);
    const hills = Array.from({ length: 28 }, (_, at): Point => {
        const x = at * 60;
        return [x, HORIZON - (18 + land(at / 5, 0.5) * 34) * along(x, 250, 900)];
    });
    return (
        path(pen().soft(hills).line(1620, HORIZON).line(0, HORIZON).close(), { fill: "@accent-11" }) +
        path(shimmer(throws, moonX), { fill: "@second-36" })
    );
}

/** The light of the moon on small waves: slim at both ends, and larger and farther apart the nearer they are. */
function shimmer(throws: Dice, moonX: number): Pen {
    const waves = pen();
    let y = HORIZON + 14;
    while (y < 880) {
        const near = (y - HORIZON) / 280;
        const high = 4 + near * 9;
        for (let count = throws.whole(1, 2); count > 0; count -= 1) {
            const x = moonX + throws.bell() * (40 + near * 110);
            const half = throws.between(26, 74) * (0.6 + near * 0.7);
            waves
                .move(x - half, y)
                .bend([x, y - high], x + half, y)
                .bend([x, y + high], x - half, y)
                .close();
        }
        y += 8 + near * 13;
    }
    return waves;
}

function fireflies(throws: Dice, many: number, scale: number, placeOf: () => Point): string {
    const [glows, dots] = [[] as string[], pen()];
    for (let nth = 0; nth < many; nth += 1) {
        const [[x, y], size] = [placeOf(), throws.between(0.6, 1.3) * scale];
        glows.push(tag("circle", { cx: Math.round(x), cy: Math.round(y), r: Math.round(38 * size), fill: "url(#g)" }));
        dots.circle(Math.round(x), Math.round(y), 4.5 * size);
    }
    return glows.join("") + path(dots, { fill: "@second" });
}
