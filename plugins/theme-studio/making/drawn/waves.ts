// The sea as Japanese cloth and prints have it: rows of round waves, each row in front of the last one.

import { type Dice, dice } from "../chance.ts";
import { HEAD, type How, type Maker, repeated, SCENE, slider, tiled } from "./maker.ts";
import { along } from "./noise.ts";
import { drawing, path, type Pen, pen, short, tag } from "./svg.ts";

export const waves: Maker = {
    id: "waves",
    label: "Japanese waves",
    detail: "Rows of round waves, one in front of the other",
    uses: ["scene", "pattern", "head"],
    sliders: [
        slider("size", "Size of the waves", 0, 100, 45),
        slider("rings", "Lines in a wave", 1, 7, 4),
        slider("swell", "Swell", 0, 100, 50),
        slider("mixed", "Different kinds of waves", 0, 100, 40),
    ],
    draw(how) {
        if (how.use === "pattern") return tile(how);
        return how.use === "head" ? head(how) : scene(how);
    },
};

function scene({ seed, values }: How): string {
    const { wide, high } = SCENE;
    const throws = dice(`${seed} sea`);
    const [first, second] = [throws.between(0, 6), throws.between(0, 6)];
    const rise = (x: number) =>
        along(x, 200, 1500) * 1.1 + Math.sin(x / 210 + first) * 0.24 + Math.sin(x / 95 + second) * 0.08;
    const edge = (x: number) => 790 - values.swell * 2.7 * rise(x);
    const radius = 52 + values.size * 1.1;
    const sunX = throws.between(940, 1260);
    const sun = { cx: sunX, cy: edge(sunX) - radius - 40, r: 150, fill: "@second" };
    return drawing(wide, high, tag("circle", sun), sea(radius, edge, wide, high, throws, values));
}

function head({ seed, values }: How): string {
    const { wide, high } = HEAD;
    const throws = dice(`${seed} sea`);
    const first = throws.between(0, 6);
    const rise = (x: number) =>
        along(x, 700, 1950) * (70 + values.swell * 0.5) + Math.sin(x / 90 + first) * values.swell * 0.12;
    const sun = { cx: throws.between(1650, 1780), cy: 46, r: 27, fill: "@second" };
    const edge = (x: number) => 150 - rise(x);
    return drawing(wide, high, tag("circle", sun), sea(17 + values.size * 0.2, edge, wide, high, throws, values));
}

/** All waves under the line `edge`, from the farthest to the nearest. */
function sea(
    radius: number,
    edge: (x: number) => number,
    wide: number,
    high: number,
    throws: Dice,
    { rings, mixed }: How["values"],
): string {
    const kinds = kindsOf(radius, rings, tag("circle", { r: radius }), Math.max(2, radius / 17));
    const rows: string[] = [];
    const top = high - Math.ceil(high / radius) * radius;
    for (let row = 0, y = top; y < high + radius * 0.9; row += 1, y += radius / 2) {
        const near = along(y, high * 0.3, high * 1.1);
        const tints = [`@accent-${Math.round(16 + near * 30)}`, `@accent-${Math.round(24 + near * 32)}`, "@second-45"];
        const waves = tints.map(() => "");
        for (let x = row % 2 ? radius : 0; x < wide + radius; x += radius * 2) {
            // What a wave is stays with its place, also where there is none.
            const [tint, kind] = [throws.next(), kindOf(throws, mixed)];
            if (y >= edge(x)) waves[tint < 0.09 ? 2 : tint < 0.5 ? 1 : 0] += place(kind, x, y);
        }
        rows.push(...waves.map((waves, at) => (waves ? tag("g", { fill: tints[at] }, waves) : "")));
    }
    return tag("defs", {}, kinds) + tag("g", { stroke: "@window", "stroke-linecap": "round" }, rows.join(""));
}

/** In a tile the waves are seen through, so of each there is only what those in front of it leave. */
function tile({ seed, values }: How): string {
    const radius = 4 * Math.round(5 + values.size * 0.12);
    const [across, down] = [Math.max(3, Math.round(240 / radius)), Math.max(4, Math.round(400 / radius))];
    const [wide, high] = [across * radius * 2, down * radius];
    // With much swell the waves are higher than they are wide.
    const tall = 4 * Math.round((high * (0.7 + values.swell * 0.006)) / 4);
    const throws = dice(`${seed} waves`);
    const tints = ["none", "@accent", "@second"];
    const waves = tints.map(() => "");
    for (let row = 0; row < down * 2; row += 1) {
        for (let column = 0; column < across; column += 1) {
            const [x, y] = [column * radius * 2 + (row % 2 ? radius : 0), ((row + 1) * radius) / 2];
            const [tint, kind] = [throws.next() * 100, kindOf(throws, values.mixed)];
            const which = tint < values.mixed * 0.12 ? 2 : tint < values.mixed * 0.6 ? 1 : 0;
            for (const [atX, atY] of repeated(x, y, radius, wide, high)) waves[which] += place(kind, atX, atY);
        }
    }
    const kinds = kindsOf(radius, values.rings, path(leftOf(pen(), radius), { stroke: "none" }), 1 + radius / 60);
    const colors = waves.map((waves, at) => (waves ? tag("g", { fill: tints[at], "fill-opacity": 0.4 }, waves) : ""));
    const transform = `scale(1 ${short(tall / high, 4)})`;
    const lines = { transform, stroke: "@text", "stroke-opacity": 0.55, "stroke-linecap": "round" };
    return tiled(wide, tall, 0.34, kinds, tag("g", lines, colors.join("")));
}

const place = (kind: number, x: number, y: number): string => `<use href='#w${kind}' x='${short(x)}' y='${short(y)}'/>`;

/** Which kind a wave is. The first is the usual one. */
function kindOf(throws: Dice, mixed: number): number {
    const [chance, other] = [throws.next() * 100, throws.whole(1, 3)];
    return chance < mixed ? other : 0;
}

/** The kinds that there are, each on its `ground`: lines, wide bands, dots and rays. */
function kindsOf(radius: number, rings: number, ground: string, thin: number): string {
    const gap = radius / (rings + 0.6);
    const [plain, wide, dots, rays] = [pen(), pen(), pen(), pen()];
    for (let ring = 1; ring < rings; ring += 1) {
        const far = radius - ring * gap;
        round(plain, radius, far);
        if (ring % 2 === 1) round(wide, radius, far - gap * 0.3);
        spread(dots, radius, far, far * 0.98, Math.round((far * 2.6) / gap));
    }
    spread(rays, radius, radius * 0.4, radius * 0.8, 4 + rings);
    round(rays, radius, radius * 0.14);
    const line = (drawn: Pen, width: number) => path(drawn, { fill: "none", "stroke-width": width });
    const rim = line(round(pen(), radius, radius), thin);
    return [line(plain, thin), line(wide, gap * 0.8), line(dots, gap * 0.4), line(rays, thin * 1.5)]
        .map((inside, kind) => tag("g", { id: `w${kind}` }, ground + rim + inside))
        .join("");
}

/** So many short lines from `from` to `to` in all directions in which a wave is seen. */
function spread(lines: Pen, radius: number, from: number, to: number, count: number) {
    const end = Math.min(endOf(radius, from), endOf(radius, to)) - 0.12;
    for (let nth = 0; nth <= count; nth += 1) {
        const way = end - ((Math.PI + 2 * end) * nth) / count;
        lines.move(Math.cos(way) * from, Math.sin(way) * from).line(Math.cos(way) * to, Math.sin(way) * to);
    }
}

/** The angle at which a ring so `far` out goes behind the waves in front of it, at its right end. */
function endOf(radius: number, far: number): number {
    const beside = (far * far + (radius * radius) / 4) / (far * radius * Math.sqrt(5));
    const below = Math.asin(far / radius / 2);
    return Math.min(below, beside < 1 ? Math.atan(0.5) - Math.acos(beside) : below);
}

/** A ring so `far` out, as much of it as is seen. */
function round(lines: Pen, radius: number, far: number): Pen {
    const way = endOf(radius, far);
    const [x, y] = [Math.cos(way) * far, Math.sin(way) * far];
    return lines.move(-x, y).arc(far, x, y, true, way > 0);
}

/** What is left of a wave where those in front are taken from it. */
function leftOf(lines: Pen, radius: number): Pen {
    const way = endOf(radius, radius);
    const [x, y] = [Math.cos(way) * radius, Math.sin(way) * radius];
    const [footX, footY] = [radius * 0.129, radius * 0.009];
    return round(lines, radius, radius)
        .arc(radius, footX, footY, false)
        .arc(radius, -footX, footY, false)
        .arc(radius, -x, y, false)
        .close();
}
