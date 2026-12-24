// A landscape as a hiking map shows it: a line for each height, the fifth heavier, and a trail up to the summit.

import { type Dice, dice } from "../chance.ts";
import { behindName, HEAD, type How, type Maker, SCENE, slider, tiled } from "./maker.ts";
import { along, type Field, field, rough, within } from "./noise.ts";
import { type Heights, heightsOf, highestOf, rangeOf, roundsAt } from "./rounds.ts";
import { drawing, path, pen, type Point, radiant, type Stop, tag } from "./svg.ts";

/** Once in so many lines, one is heavier. */
const HEAVY = 5;

/** A line with no more places than this is no hill, but a speck. */
const SPECK = 6;

export const hills: Maker = {
    id: "hills",
    label: "Contour lines",
    detail: "A landscape as a hiking map shows it",
    uses: ["scene", "pattern", "head"],
    sliders: [
        slider("lines", "Lines", 6, 26, 14),
        slider("size", "Size of the hills", 0, 100, 50),
        slider("rough", "Roughness", 0, 100, 35),
        slider("tint", "Color in the heights", 0, 100, 45),
    ],
    draw(how) {
        if (how.use === "pattern") return tile(how);
        return how.use === "head" ? head(how) : scene(how);
    },
};

function scene({ seed, values }: How): string {
    const { wide, high } = SCENE;
    const land = landOf(seed, 280 + values.size * 4, values.rough / 160);
    const throws = dice(`${seed} summit`);
    const [middleX, middleY] = [throws.between(1080, 1340), throws.between(540, 740)];
    const mountain: Field = (x, y) => Math.exp(-((x - middleX) ** 2 + (y - middleY) ** 2 * 1.5) / 2 / 330 ** 2);
    const raised: Field = (x, y) => land(x, y) * 0.75 + 1.15 * mountain(x, y);
    const heights = heightsOf(raised, wide, high, 22 + values.lines * 0.6);
    const summit = highestOf(heights, (x, y) => Math.hypot(x - middleX, y - middleY) < 300);
    return drawing(
        wide,
        high,
        tag("defs", {}, radiant("a", WEAKER, summit, 1350)),
        lines(heights, values.lines, values.tint, { stroke: "url(#a)", "stroke-width": 1.4 }),
        trail(raised, summit, throws),
    );
}

/** The lines are weaker the farther they are from the summit. */
const WEAKER: readonly Stop[] = [
    [0, "@accent"],
    [0.5, "@accent", 0.65],
    [1, "@accent", 0.35],
];

function head({ seed, values }: How): string {
    const { from, wide, high } = HEAD;
    const heights = heightsOf(landOf(seed, 115 + values.size * 1.2, values.rough / 160), wide - from, high, 11);
    const drawn = lines(heights, values.lines * 0.7, values.tint * 1.6, { stroke: "@accent", "stroke-width": 1.2 });
    return behindName("", tag("g", { transform: `translate(${from})` }, drawn));
}

function tile({ seed, values }: How): string {
    const side = 480;
    const across = Math.round(within(4.6 - values.size / 28, 1, 5));
    const land = rough(field(dice(`${seed} land`), across, across), 3, values.rough / 160);
    const heights = heightsOf((x, y) => land((x / side) * across, (y / side) * across), side, side, 16);
    const look = { stroke: "@text", "stroke-opacity": 0.6, "stroke-width": 1.2 };
    return tiled(side, side, 0.55, "", lines(heights, values.lines * 0.75, values.tint * 1.4, look));
}

/** Land with hills about so `wide`. */
function landOf(seed: number, wide: number, much: number): Field {
    const land = rough(field(dice(`${seed} land`)), 3, much);
    return (x, y) => land(x / wide + 7, y / wide + 9);
}

/** So `many` lines round the heights, and in the upper half of them a sheet of color in each. */
function lines(heights: Heights, many: number, tint: number, look: Record<string, string | number>): string {
    const [least, most] = rangeOf(heights);
    const all = Array.from({ length: Math.round(many) }, (_, nth) => {
        const drawn = pen();
        for (const round of roundsAt(heights, least + ((most - least) * (nth + 1)) / (many + 1))) {
            if (round.length > SPECK) drawn.soft(round, true);
        }
        const isHeavy = nth % HEAVY === HEAVY - 1;
        return path(drawn, {
            "stroke-width": isHeavy ? Number(look["stroke-width"]) * 2 : undefined,
            "fill-opacity": nth * 2 < many - 1 ? 0 : undefined,
        });
    });
    const sheets = { fill: "@accent", "fill-opacity": (tint / 100) * (1.6 / many), "fill-rule": "evenodd" };
    return tag("g", { ...look, ...sheets }, all.join(""));
}

/** The way up to the `summit` in dashes, as steep as one can walk, and a sign at its top. */
function trail(land: Field, summit: Point, throws: Dice): string {
    const way: Point[] = [];
    let [x, y] = [throws.between(380, 620), 1010];
    for (let step = 0; step < 140 && Math.hypot(summit[0] - x, summit[1] - y) > 26; step += 1) {
        way.push([x, y]);
        const slope = [land(x + 4, y) - land(x - 4, y), land(x, y + 4) - land(x, y - 4)];
        const steep = Math.hypot(slope[0], slope[1]) || 1;
        const near = along(Math.hypot(summit[0] - x, summit[1] - y), 700, 60);
        const toward = Math.atan2(summit[1] - y, summit[0] - x) + Math.sin(step / 5) * 1.1 * (1 - near);
        const goX = Math.cos(toward) + (slope[0] / steep) * 0.35;
        const goY = Math.sin(toward) + (slope[1] / steep) * 0.35;
        const long = Math.hypot(goX, goY) || 1;
        x += (goX / long) * 22;
        y += (goY / long) * 22;
    }
    const [atX, atY] = summit;
    const dashes = { "stroke-dasharray": "9 9", "stroke-linecap": "round", "stroke-opacity": 0.85 };
    const sign = pen()
        .move(atX, atY - 15)
        .line(atX + 13, atY + 7)
        .line(atX - 13, atY + 7)
        .close();
    return (
        path(pen().soft([...way, summit]), { fill: "none", stroke: "@second", "stroke-width": 3, ...dashes }) +
        path(sign, { fill: "@second" })
    );
}
