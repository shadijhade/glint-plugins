// A window of colored glass, with thin gaps between its pieces. The colors are strong where the light comes from.

import { type Dice, dice } from "../chance.ts";
import { type Cell, cellsOf, cut } from "./cells.ts";
import { HEAD, type How, type Maker, repeated, SCENE, slider, tiled } from "./maker.ts";
import { along, field } from "./noise.ts";
import { drawing, path, type Pen, pen, type Point } from "./svg.ts";

export const glass: Maker = {
    id: "glass",
    label: "Colored glass",
    detail: "Pieces of glass with a light behind them",
    uses: ["scene", "pattern", "head"],
    sliders: [
        slider("size", "Size of the pieces", 0, 100, 45),
        slider("loose", "Unevenness", 0, 100, 80),
        slider("gap", "Gaps", 0, 100, 35),
        slider("light", "Light", 0, 100, 60),
    ],
    draw: (how) => (how.use === "pattern" ? tile(how) : pane(how)),
};

function pane({ use, seed, values }: How): string {
    const isHead = use === "head";
    const { wide, high } = isHead ? HEAD : SCENE;
    const size = isHead ? 26 + values.size * 0.4 : 70 + values.size * 1.5;
    const throws = dice(`${seed} glass`);
    const pieces = piecesOf(throws, wide + 2 * size, high + 2 * size, size, values);
    const sunX = isHead ? throws.between(1780, 1920) : throws.between(1120, 1380);
    const sunY = isHead ? 50 : throws.between(620, 820);
    const reach = (isHead ? 700 : 900) * (0.5 + values.light / 100);
    const clouds = field(dice(`${seed} clouds`));
    const tones = dice(`${seed} tones`);
    const shines = pen();
    const all = new Map<string, Pen>();
    for (const piece of pieces) {
        const [x, y] = [piece.x - size, piece.y - size];
        const [tone, chance] = [tones.next(), tones.next()];
        // The light reaches farther to the sides than up, for a window is wide.
        const straight = Math.hypot((x - sunX) * (isHead ? 1 : 0.72), y - sunY) / reach;
        const away = straight + clouds(x / size / 4, y / size / 4) * 0.25;
        const much = Math.round((1 - along(away, 0, 1.15)) * (0.55 + tone * 0.45) * 20) / 20;
        const shine = shineOf(piece, size, tones);
        if (much <= 0) continue;
        const color = away < 0.22 + chance * 0.2 ? "@second" : chance > 0.93 ? "@folder" : "@accent";
        const key = `${color} ${much}`;
        all.set(key, lay(all.get(key) ?? pen(), piece.corners, x, y));
        if (much > 0.2) lay(shines, shine, x, y);
    }
    const colors = [...all].map(([key, lines]) => {
        const [fill, much] = key.split(" ");
        return path(lines, { fill, "fill-opacity": Number(much) });
    });
    return drawing(wide, high, ...colors, path(shines, SHINE));
}

function tile({ seed, values }: How): string {
    const side = 480;
    const size = 40 + values.size * 1.1;
    const tones = dice(`${seed} tones`);
    const [plain, accent, second, shines] = [pen(), pen(), pen(), pen()];
    for (const piece of piecesOf(dice(`${seed} glass`), side, side, size, values)) {
        const chance = tones.next() * 100;
        const color = chance < values.light * 0.45 ? accent : chance < values.light * 0.6 ? second : plain;
        const shine = shineOf(piece, size, tones);
        for (const [x, y] of repeated(piece.x, piece.y, size * 1.5, side)) {
            lay(color, piece.corners, x, y);
            if (color !== plain) lay(shines, shine, x, y);
        }
    }
    return tiled(
        side,
        side,
        0.6,
        "",
        path(plain, { fill: "@text", "fill-opacity": 0.12 }),
        path(accent, { fill: "@accent", "fill-opacity": 0.55 }),
        path(second, { fill: "@second", "fill-opacity": 0.55 }),
        path(shines, SHINE),
    );
}

/** The ground of a window, broken into pieces that are about so large. */
const piecesOf = (throws: Dice, wide: number, high: number, size: number, { loose, gap }: How["values"]): Cell[] =>
    cellsOf(throws, {
        wide,
        high,
        across: Math.max(2, Math.round(wide / size)),
        down: 2 * Math.max(1, Math.round(high / size / 1.732)),
        loose: loose / 100,
        gap: 0.5 + gap * size * 0.0005,
    });

const SHINE = { fill: "#ffffff", "fill-opacity": 0.13 };

/** The bright stripe on a piece of glass. */
function shineOf({ corners }: Cell, size: number, throws: Dice): Point[] {
    const [from, wide] = [throws.between(-0.4, 0.2) * size, throws.between(0.08, 0.26) * size];
    return cut(cut(corners, 0.8, 0.6, from + wide), -0.8, -0.6, -from);
}

/** Draws what has these corners round a place, if anything is left of it. */
function lay(lines: Pen, corners: readonly Point[], x: number, y: number): Pen {
    const placed = corners.map(([toX, toY]): Point => [x + toX, y + toY]);
    return corners.length > 2 ? lines.straight(placed, true) : lines;
}
