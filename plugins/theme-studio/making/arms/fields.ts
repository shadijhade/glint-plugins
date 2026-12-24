// The lines of a field: how it is parted in two tinctures, and the bands and crosses that lie on it. All of them reach
// beyond the shield, which cuts them off.

import { type Pen, pen, type Point } from "../drawn/svg.ts";

/** How a field is divided in two. */
export type Parted = "pale" | "fess" | "bend" | "chevron" | "saltire" | "quarterly" | "gyronny";
/** How a field goes from one tincture to the other again and again. */
export type Varied = "barry" | "paly" | "bendy" | "checky" | "lozengy";
/** What lies on a field. */
export type Ordinary = "chief" | "fess" | "pale" | "bend" | "chevron" | "cross" | "saltire" | "bordure";
/** What a line looks like. */
export type Edge = "straight" | "wavy" | "embattled" | "indented";

/** What the lines have to know of a shield, which is 200 wide: how high it is, and how far down they cross. */
export interface Room {
    readonly high: number;
    readonly middle: number;
}

/** Further than any shield reaches from its middle. */
const FAR = 220;

/** Half of how high a band is with charges on it, and of one that lies between them: that is a fifth of the shield. */
const [WIDE, NARROW] = [36, 20];

/** How high a chevron is, and how far above the middle its point. */
const CHEVRON = { high: 48, up: 50 };

/** A line from place to place. Where one bends, it says toward what. */
type Way = readonly (readonly [to: Point, by?: Point])[];

/** How far above the middle the arms of a cross meet the upright. */
const RISE = 6;

/** How long one tooth or wave of a line is, and how far it goes to each side. */
const TEETH = { wavy: [50, 15], embattled: [40, 9], indented: [28, 9] } as const;

/** A line from left to right at the height `down`, with its teeth alike on both sides of the middle. */
function lineOf(edge: Edge, down: number, isTurned = false): Way {
    if (edge === "straight") return [[[-FAR, down]], [[FAR, down]]];
    const [long, high] = TEETH[edge];
    const [upper, lower] = isTurned ? [down + high, down - high] : [down - high, down + high];
    const count = Math.ceil(FAR / long);
    const places = Array.from({ length: 2 * count + 1 }, (_, nth) => (nth - count) * long);
    if (edge === "wavy")
        return places.map((x, nth) => [
            [x, down],
            [x - long / 2, nth % 2 ? upper : lower],
        ]);
    if (edge === "indented") return places.flatMap((x): Way => [[[x - long / 2, lower]], [[x, upper]]]);
    return places.flatMap((x): Way => {
        const [from, to] = [x - long / 4, x + long / 4];
        return [[[from, lower]], [[from, upper]], [[to, upper]], [[to, lower]]];
    });
}

/** `way` from its end to its beginning. */
const back = (way: Way): Way => way.map((_, nth) => [way[way.length - 1 - nth][0], way[way.length - nth]?.[1]]);

/** Draws along `ways`, one after another, turned round `middle` by so many degrees. */
function along(ways: readonly Way[], middle: Point, degrees: number, drawn: Pen = pen()): Pen {
    const turn = (degrees * Math.PI) / 180;
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
    const at = ([x, y]: Point): Point => [middle[0] + x * cos - y * sin, middle[1] + x * sin + y * cos];
    ways.flat().forEach(([to, by], nth) => {
        const [x, y] = at(to);
        if (nth === 0) drawn.move(x, y);
        else if (by) drawn.bend(at(by), x, y);
        else drawn.line(x, y);
    });
    return drawn.close();
}

/** A band through `middle`, twice as high as `half`. */
function band(edge: Edge, half: number, middle: Point, degrees: number, drawn?: Pen): Pen {
    // The teeth of a wall stand out on both sides. Waves and zigzags go on side by side.
    const [upper, lower] = [lineOf(edge, -half), lineOf(edge, half, edge === "embattled")];
    return along([upper, back(lower)], middle, degrees, drawn);
}

/** All that is on one side of a line through `middle`: below it, or above it where it is turned by 180 degrees. */
const beyond = (edge: Edge, middle: Point, degrees: number): Pen =>
    along([lineOf(edge, 0), [[[FAR, FAR]], [[-FAR, FAR]]]], middle, degrees);

/** A band with a point, whose upper edge has it at `top`. It is `high`, and falls as steeply as it is wide. */
function chevron(top: number, high: number): Pen {
    const foot = top + FAR + 100;
    const upper: readonly Point[] = [
        [-FAR, foot],
        [100, top],
        [FAR + 200, foot],
    ];
    const lower = upper.map(([x, y]): Point => [x, y + high]).reverse();
    return pen().straight([...upper, ...lower], true);
}

/** Far out from the middle of a shield, by the winds. */
const WINDS: Readonly<Record<string, Point>> = {
    n: [0, -FAR],
    ne: [FAR, -FAR],
    e: [FAR, 0],
    se: [FAR, FAR],
    s: [0, FAR],
    sw: [-FAR, FAR],
    w: [-FAR, 0],
    nw: [-FAR, -FAR],
};

/** The parts of a field with the second tincture that go out from its middle, each by the winds between which it is. */
const PARTS = {
    quarterly: ["n ne e", "s sw w"],
    saltire: ["ne se", "sw nw"],
    gyronny: ["n ne", "e se", "s sw", "w nw"],
} as const;

/** What has the second tincture in a field that is parted. */
export function partOf(parted: Parted, room: Room, edge: Edge): string {
    const middle: Point = [100, room.middle];
    if (parted === "chevron") return chevron(room.middle - 26, 2 * FAR).text;
    if (parted === "fess") return beyond(edge, middle, 0).text;
    if (parted === "bend") return beyond(edge, middle, 45).text;
    if (parted === "pale") return beyond(edge, middle, -90).text;
    const drawn = pen();
    for (const winds of PARTS[parted]) {
        const out = winds.split(" ").map((wind): Point => [100 + WINDS[wind][0], room.middle + WINDS[wind][1]]);
        drawn.straight([middle, ...out], true);
    }
    return drawn.text;
}

/** How far down a chief goes. */
export const topOf = (room: Room): number => Math.round(room.high * 0.3);

/** What has the second tincture in a field below a chief that goes from the one to the other again and again. */
export function rowsOf(varied: Varied, room: Room): string {
    const [top, drawn] = [topOf(room), pen()];
    const bar = (x: number, y: number, wide: number, high: number) =>
        drawn
            .move(x, y)
            .line(x + wide, y)
            .line(x + wide, y + high)
            .line(x, y + high)
            .close();
    const all = {
        barry() {
            const high = (room.high - top) / 6;
            for (let y = top + high; y < room.high; y += 2 * high) bar(0, y, 200, high);
        },
        paly() {
            for (let x = 200 / 6; x < 200; x += 400 / 6) bar(x, top, 200 / 6, room.high);
        },
        bendy() {
            const high = 25;
            for (let y = -5 * high; y < 6 * high; y += 2 * high) {
                const way: Way = [[[-FAR, y]], [[FAR, y]], [[FAR, y + high]], [[-FAR, y + high]]];
                along([way], [100, room.middle], 45, drawn);
            }
        },
        checky() {
            const side = 40;
            for (let row = 0; top + row * side < room.high; row += 1) {
                for (let x = row % 2 ? 0 : side; x < 200; x += 2 * side) bar(x, top + row * side, side, side);
            }
        },
        lozengy() {
            const [wide, high] = [25, 34];
            for (let y = top; y < room.high + high; y += 2 * high) {
                for (let x = 0; x <= 200; x += 2 * wide) {
                    drawn
                        .move(x, y - high)
                        .line(x + wide, y)
                        .line(x, y + high)
                        .line(x - wide, y)
                        .close();
                }
            }
        },
    };
    all[varied]();
    return drawn.text;
}

/** What lies on the field, as a path. A bordure isn't one: it goes along the outline of the shield. */
export function ordinaryOf(kind: Exclude<Ordinary, "bordure">, room: Room, edge: Edge, isWide: boolean): string {
    const { middle } = room;
    const half = isWide ? WIDE : NARROW;
    switch (kind) {
        case "chief":
            return beyond(edge, [100, topOf(room)], 180).text;
        case "fess":
            return band(edge, half, [100, middle], 0).text;
        case "pale":
            return band(edge, half, [100, middle], 90).text;
        case "bend":
            return band(edge, half, [100, middle], 45).text;
        case "chevron":
            return chevron(middle - CHEVRON.up, CHEVRON.high).text;
        case "cross":
            return band("straight", half, [100, middle - RISE], 90, band("straight", half, [100, middle - RISE], 0))
                .text;
        case "saltire":
            return band("straight", half, [100, middle], 45, band("straight", half, [100, middle], -45)).text;
    }
}

/** What a charge can lie beside. */
export type Beside = "chief" | "fess" | "bend" | "chevron" | "cross" | "saltire";

/** How far a place is from what lies on the field between the charges. It is less than 0 within it. */
export function awayFrom(kind: Beside, room: Room, edge: Edge, [x, y]: Point): number {
    const [out, down] = [Math.abs(x - 100), y - room.middle];
    const teeth = edge === "straight" ? 0 : 8;
    switch (kind) {
        case "chief":
            return y - topOf(room) - teeth;
        case "fess":
            return Math.abs(down) - NARROW - teeth;
        case "bend":
            return Math.abs(x - 100 - down) / Math.SQRT2 - NARROW - teeth;
        case "chevron": {
            const from = down + CHEVRON.up - out;
            return Math.max(-from, from - CHEVRON.high) / Math.SQRT2;
        }
        case "cross":
            return Math.min(out, Math.abs(down + RISE)) - NARROW;
        case "saltire":
            return Math.abs(out - Math.abs(down)) / Math.SQRT2 - NARROW;
    }
}
