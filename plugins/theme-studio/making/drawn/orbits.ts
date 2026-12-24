// A small sun with its planets, each on its own way round it, as a clockwork of the sky shows them.

import { type Dice, dice } from "../chance.ts";
import { behindName, HEAD, type How, type Maker, SCENE, slider } from "./maker.ts";
import { drawing, glow, graded, path, pen, type Point, short, tag } from "./svg.ts";

export const orbits: Maker = {
    id: "orbits",
    label: "Orbits",
    detail: "Planets on their way round a sun",
    uses: ["scene", "head"],
    sliders: [
        slider("planets", "Planets", 1, 9, 6),
        slider("size", "Size of the planets", 10, 100, 45),
        slider("tilt", "Tilt", 0, 100, 45),
        slider("belt", "Belt of stones", 0, 100, 50),
    ],
    draw({ use, seed, values }) {
        const isHead = use === "head";
        const { wide, high } = isHead ? HEAD : SCENE;
        const throws = dice(`${seed} orbits`);
        // A head shows the same from farther away.
        const lie: Lie = {
            x: isHead ? throws.between(1760, 1870) : throws.between(1040, 1240),
            y: isHead ? 54 : throws.between(590, 690),
            turn: throws.between(-26, -12) * (isHead ? 0.4 : 1),
            scale: isHead ? 0.34 : 1,
        };
        const place = `translate(${short(lie.x)} ${short(lie.y)}) rotate(${short(lie.turn)}) scale(${lie.scale})`;
        const system = tag("g", { transform: place }, systemOf({ use, seed, values }, lie));
        return isHead ? behindName(DEFS, system) : drawing(wide, high, tag("defs", {}, DEFS), system);
    },
};

/** Where the sun is, how its planets' ways lie round it, and from how far all of it is seen. */
interface Lie {
    x: number;
    y: number;
    turn: number;
    scale: number;
}

/** The colors of the planets, on the side to the sun and on the other one. */
const COLORS = [
    { day: "@accent", night: "@accent-30" },
    { day: "@folder", night: "@folder-30" },
    { day: "@second", night: "@second-30" },
    { day: "@accent-65", night: "@accent-20" },
] as const;

/** The light of the sun, and a planet's way from day to night. */
const DEFS = [
    glow("light", "@second", 0.6),
    ...COLORS.map(({ day, night }, at) => {
        return graded(`p${at}`, [
            [0.4, day],
            [1, night],
        ]);
    }),
].join("");

/** The sun in the middle, and all that turns round it. */
function systemOf({ use, seed, values: { planets, size, tilt, belt } }: How, lie: Lie): string {
    const flat = 1 - tilt * 0.0078;
    const gap = 840 / planets;
    const beltAt = Math.floor(planets * 0.45);
    const thin = use === "head" ? 3 : 1.6;
    const all = Array.from({ length: planets }, (_, nth) => {
        const throws = dice(`${seed} planet ${nth}`);
        const far = 170 + (nth + throws.between(0.1, 0.5) + (nth >= beltAt && belt > 0 ? 0.5 : 0)) * gap;
        const wide =
            (14 + size * 0.7) *
            (0.35 + 0.85 * Math.sin((Math.PI * (nth + 1.4)) / (planets + 1.6))) *
            throws.between(0.7, 1.15);
        return { nth, far, wide, throws };
    });
    const others: Point[] = [];
    const worlds = all.map(({ nth, far, wide, throws }) => {
        const [x, y] = freeOf(throws, far, flat, others, use === "head" ? HEAD : SCENE, lie);
        others.push([x, y]);
        return world(throws, nth, x, y, wide, thin);
    });
    const ways = all.map(({ nth, far }) =>
        tag("ellipse", { rx: far, ry: far * flat, "stroke-dasharray": nth % 3 === 1 ? "4 12" : undefined }),
    );
    const lines = {
        fill: "none",
        stroke: "@accent",
        "stroke-opacity": 0.45,
        "stroke-width": thin,
        "stroke-linecap": "round",
    };
    const marks = { r: 82, stroke: "@second", "stroke-width": 9, "stroke-dasharray": "2.6 10.28", fill: "none" };
    return (
        tag("g", lines, ways.join("")) +
        stones(dice(`${seed} stones`), 170 + (beltAt + 0.3) * gap, flat, belt) +
        tag("circle", { r: 330, fill: "url(#light)" }) +
        tag("circle", { r: 54, fill: "@second" }) +
        tag("circle", marks) +
        worlds.join("")
    );
}

/** A place on the way of a planet that is in the drawing, and as far as can be from the other planets. */
function freeOf(
    throws: Dice,
    far: number,
    flat: number,
    others: readonly Point[],
    { wide, high }: { wide: number; high: number },
    { x, y, turn, scale }: Lie,
): Point {
    const [cos, sin] = [Math.cos((turn * Math.PI) / 180) * scale, Math.sin((turn * Math.PI) / 180) * scale];
    let [best, place]: [number, Point] = [-Infinity, [far, 0]];
    for (let nth = 0; nth < 40; nth += 1) {
        const way = throws.between(0, 2 * Math.PI);
        const [toX, toY] = [Math.cos(way) * far, Math.sin(way) * far * flat];
        const [seenX, seenY] = [x + toX * cos - toY * sin, y + toX * sin + toY * cos];
        const edge = Math.min(seenX, wide - seenX, (seenY / high) * wide, (1 - seenY / high) * wide);
        const near = Math.min(700, ...others.map(([otherX, otherY]) => Math.hypot(toX - otherX, toY - otherY)));
        const good = near + Math.min(0, edge - wide * 0.09) * 20;
        if (good > best) [best, place] = [good, [toX, toY]];
    }
    return place;
}

/** A planet with its bright side to the sun. Some have a ring, some have stripes, and some have a moon. */
function world(throws: Dice, nth: number, x: number, y: number, size: number, thin: number): string {
    const [kind, lean] = [throws.next(), throws.between(-30, 30)];
    const color = nth % COLORS.length;
    const lines = { fill: "none", stroke: COLORS[color].day, "stroke-linecap": "round" };
    const ground = tag("circle", {
        r: size,
        fill: `url(#p${color})`,
        transform: `rotate(${short((Math.atan2(y, x) * 180) / Math.PI - 90, 0)})`,
    });
    let all = ground;
    if (kind < 0.35 && size > 20) all = ringed(ground, size, lean, lines);
    else if (kind < 0.65 && size > 20) {
        all += tag("g", { transform: `rotate(${short(lean, 0)})` }, stripes(size));
    } else if (kind < 0.85) all += moon(size, throws.between(0, 6), thin, lines);
    return tag("g", { transform: `translate(${short(x)} ${short(y)})` }, all);
}

/** A planet in its ring, the front half of which is before it. */
function ringed(ground: string, size: number, lean: number, lines: Record<string, string>): string {
    const [wide, high] = [size * 1.95, size * 0.5];
    const front = `M${short(-wide)} 0A${short(wide)} ${short(high)} 0 0 0 ${short(wide)} 0`;
    const look = {
        ...lines,
        "stroke-width": size * 0.2,
        "stroke-opacity": 0.75,
        transform: `rotate(${short(lean, 0)})`,
    };
    return tag("ellipse", { rx: wide, ry: high, ...look }) + ground + tag("path", { d: front, ...look });
}

function stripes(size: number): string {
    const drawn = pen();
    for (const at of [-0.5, -0.12, 0.3, 0.62]) {
        const half = Math.sqrt(1 - at * at) * size * 0.86;
        drawn.move(-half, at * size).line(half, at * size);
    }
    return path(drawn, {
        stroke: "@window",
        "stroke-opacity": 0.3,
        "stroke-width": size * 0.13,
        "stroke-linecap": "round",
    });
}

function moon(size: number, way: number, thin: number, lines: Record<string, string>): string {
    const far = size * 1.6 + 8;
    const place = { cx: Math.cos(way) * far, cy: Math.sin(way) * far };
    return (
        tag("circle", { r: far, ...lines, "stroke-opacity": 0.4, "stroke-width": thin * 0.8 }) +
        tag("circle", { ...place, r: 3 + size * 0.14, fill: "@text", "fill-opacity": 0.8 })
    );
}

/** Small stones on a wide way of their own. */
function stones(throws: Dice, far: number, flat: number, many: number): string {
    const [small, large] = [pen(), pen()];
    for (let nth = 0; nth < many * 3; nth += 1) {
        const [way, away] = [throws.between(0, 2 * Math.PI), far + throws.bell() * 17];
        (throws.does(0.25) ? large : small).dot(Math.cos(way) * away, Math.sin(way) * away * flat);
    }
    const look = { stroke: "@text", "stroke-opacity": 0.5, "stroke-linecap": "round" };
    return path(small, { ...look, "stroke-width": 3 }) + path(large, { ...look, "stroke-width": 6 });
}
