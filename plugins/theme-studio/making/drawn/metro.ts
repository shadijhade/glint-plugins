// The map of an underground that there is nowhere: lines in all colors that run side by side, part and meet again.

import { type Dice, dice } from "../chance.ts";
import { behindName, behindWindow, HEAD, type How, type Maker, SCENE, slider } from "./maker.ts";
import { path, type Pen, pen, type Point, tag } from "./svg.ts";

export const metro: Maker = {
    id: "metro",
    label: "Underground map",
    detail: "Colored lines with their stations",
    uses: ["scene", "head"],
    sliders: [
        slider("lines", "Lines", 2, 10, 7),
        slider("thick", "Thickness", 0, 100, 40),
        slider("stations", "Stations", 0, 100, 55),
        slider("bends", "Soft bends", 0, 100, 50),
    ],
    draw(how) {
        const { use, seed, values } = how;
        const throws = dice(`${seed} map`);
        if (use === "head") {
            const x = throws.between(1380, 1480);
            const main = { x, y: 50, way: 0, long: throws.between(1780, 1880) - x, lines: values.lines };
            // There is room for seven lines. More of them are thinner.
            const thick = (5 + values.thick * 0.06) * Math.min(1, 7 / values.lines);
            return behindName("", map([main], how, thick, 0.55));
        }
        const [x, y] = [throws.between(1120, 1320), throws.between(520, 700)];
        const many = Math.ceil(values.lines / 2);
        const [back, up] = [throws.between(300, 480), throws.between(130, 240)];
        const bundles = [
            { x: x - back, y, way: 0, long: back + throws.between(90, 170), lines: many },
            { x, y: y - up, way: 2, long: up + throws.between(90, 170), lines: values.lines - many },
        ];
        return behindWindow("", river(throws), map(bundles, how, 9 + values.thick * 0.14, 1));
    },
};

/** Lines that run side by side for a while. */
interface Bundle {
    x: number;
    y: number;
    /** Which way they go from there, in eighths of a turn: 0 is to the right, and 2 is down. */
    way: number;
    long: number;
    /** How many there are. */
    lines: number;
}

/** The color of each line. There are as many as there can be lines. */
const COLORS = ["@accent", "@folder", "@teal", "@pink", "@green", "@purple", "@red", "@blue", "@orange", "@yellow"];

/** A step so many eighths of a turn from the right. */
const stepOf = (way: number): Point => [Math.cos((way * Math.PI) / 4), Math.sin((way * Math.PI) / 4)];

const add = ([x, y]: Point, [toX, toY]: Point, far: number): Point => [x + toX * far, y + toY * far];

/** How far one of so many lines is from the middle of them. */
const asideOf = (line: number, lines: number, gap: number): number => (line - (lines - 1) / 2) * gap;

function map(bundles: readonly Bundle[], { use, seed, values }: How, thick: number, scale: number): string {
    const { wide, high } = use === "head" ? HEAD : SCENE;
    const isIn = ([x, y]: Point) => x >= -40 && y >= -40 && x <= wide + 40 && y <= high + 40;
    const gap = thick * 1.45;
    // Without stations it is farther to the next one than any line goes.
    const apart = values.stations > 0 ? (230 - values.stations * 1.5) * scale : Infinity;
    const [lines, stops, signs]: [string[], [color: string, dots: Pen][], Pen] = [[], [], pen()];
    for (const [nth, bundle] of bundles.entries()) {
        const throws = dice(`${seed} bundle ${nth}`);
        const [endX, endY] = add([bundle.x, bundle.y], stepOf(bundle.way), bundle.long);
        const ahead = endsOf(throws, { ...bundle, x: endX, y: endY }, gap, scale);
        const behind = endsOf(throws, { ...bundle, way: bundle.way + 4 }, gap, scale);
        changes(signs, throws, bundle, gap, apart * 1.2);
        for (let line = 0; line < bundle.lines; line += 1) {
            const [one, other] = [ahead(line), behind(bundle.lines - 1 - line)];
            const [stroke, dots] = [COLORS[lines.length], pen()];
            for (const place of [...stationsOn(one, apart, isIn), ...stationsOn(other, apart, isIn)])
                dots.dot(...place);
            lines.push(path(bent([...other.reverse(), ...one], (14 + values.bends * 0.7) * scale), { stroke }));
            stops.push([stroke, dots]);
        }
    }
    const dotted = (drawn: Pen, stroke: string, much: number) => path(drawn, { stroke, "stroke-width": thick * much });
    const all = [
        ...stops.map(([color, dots]) => dotted(dots, color, 2) + dotted(dots, "@window", 1.1)),
        dotted(signs, "@text", 2.1) + dotted(signs, "@window", 1.2),
    ];
    return (
        tag("g", { fill: "none", "stroke-width": thick, "stroke-linejoin": "round" }, lines.join("")) +
        tag("g", { fill: "none", "stroke-linecap": "round" }, all.join(""))
    );
}

/** The signs where one can change from one line to another: each goes over some or all of the lines of a bundle. */
function changes(signs: Pen, throws: Dice, { x, y, way, long, lines }: Bundle, gap: number, apart: number) {
    const [ahead, across, last] = [stepOf(way), stepOf(way + 2), lines - 1];
    const count = Math.floor(long / apart);
    for (let nth = 0; nth < count; nth += 1) {
        const middle = add([x, y], ahead, ((nth + 0.5) / count) * long);
        const [one, other] = throws.does(0.4) ? [0, last] : [throws.whole(0, last), throws.whole(0, last)];
        const [from, to] = [one, other].map((line) => add(middle, across, asideOf(line, lines, gap)));
        if (one === other) signs.dot(...from);
        else signs.move(...from).line(...to);
    }
}

/** How each line of a bundle goes on from its end: they turn off one after another, and a second time farther on. */
function endsOf(throws: Dice, { x, y, way, lines }: Bundle, gap: number, scale: number): (line: number) => Point[] {
    const [turn, next] = [throws.one([-1, 1]), throws.one([-1, 1])];
    const [apart, far, further] = [throws.between(1.5, 4), throws.between(90, 260), throws.between(1.2, 3)];
    const goesOn = throws.does(0.6);
    const [ahead, across, off, on] = [stepOf(way), stepOf(way + 2), stepOf(way + turn), stepOf(way + turn + next)];
    return (line) => {
        // The line at the side to which they turn is the first to leave: so none has to cross another.
        const order = turn > 0 ? lines - 1 - line : line;
        const start = add(add([x, y], across, asideOf(line, lines, gap)), ahead, order * apart * gap);
        if (order === lines - 1 && goesOn && lines > 1) return [start, add(start, ahead, 2400)];
        const later = next === turn ? order : lines - 1 - order;
        const corner = add(start, off, far * scale + later * further * gap);
        return [start, corner, add(corner, on, 2400)];
    };
}

/** Which way it is from one place to another, as a step, and how far. */
function wayTo([fromX, fromY]: Point, [toX, toY]: Point): { step: Point; long: number } {
    const long = Math.hypot(toX - fromX, toY - fromY) || 1;
    return { step: [(toX - fromX) / long, (toY - fromY) / long], long };
}

/** Places on a line that are so far `apart`, as long as they are in the drawing. */
function stationsOn(line: readonly Point[], apart: number, isIn: (place: Point) => boolean): Point[] {
    return line.slice(1).flatMap((to, at) => {
        const [from, all]: [Point, Point[]] = [line[at], []];
        const { step, long } = wayTo(from, to);
        for (let far = apart * 0.6; far < long - apart * 0.3; far += apart) {
            const place = add(from, step, far);
            if (!isIn(place)) break;
            all.push(place);
        }
        return all;
    });
}

/** A line with round corners. */
function bent(corners: readonly Point[], round: number): Pen {
    const drawn = pen().move(...corners[0]);
    for (let at = 1; at < corners.length - 1; at += 1) {
        const [before, after] = [corners[at - 1], corners[at + 1]].map((other) => {
            const { step, long } = wayTo(corners[at], other);
            return add(corners[at], step, Math.min(round, long / 2));
        });
        drawn.line(...before).bend(corners[at], ...after);
    }
    return drawn.line(...corners[corners.length - 1]);
}

/** A broad river under the lines. */
function river(throws: Dice): string {
    const start = throws.between(200, 700);
    const banks: readonly Point[] = [
        [start - 500, -60],
        [start, 440],
        [start + throws.between(160, 420), 440],
        [start + 1100, 1180],
    ];
    return path(bent(banks, 120), { fill: "none", stroke: "@accent", "stroke-opacity": 0.13, "stroke-width": 86 });
}
