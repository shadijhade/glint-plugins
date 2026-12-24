// Writes drawings as SVG, in few letters: a theme has 64 KB of room for one, and Glint reads it anew each time.

/** A place in a drawing: how far right it is, and how far down. */
export type Point = readonly [x: number, y: number];

/** What is said of an element, by the names that SVG has for it. What is `undefined` is left out. */
export type Says = Readonly<Record<string, string | number | undefined>>;

/** Writes the lines of a path. Each step goes on from where the last one ended, and all numbers have one decimal. */
export interface Pen {
    /** Goes to a place without a line. */
    move(x: number, y: number): Pen;
    line(x: number, y: number): Pen;
    /** A line that bends once, toward `by`. */
    bend(by: Point, x: number, y: number): Pen;
    /** A line that leaves toward `first` and comes in from `second`. */
    curve(first: Point, second: Point, x: number, y: number): Pen;
    /** A part of a circle, the shorter way round unless `isLong`. */
    arc(radius: number, x: number, y: number, isClockwise?: boolean, isLong?: boolean): Pen;
    /** Goes back to where the line began. */
    close(): Pen;
    /** A soft line along `points`, which only comes near those in the middle. */
    soft(points: readonly Point[], isClosed?: boolean): Pen;
    /** Straight lines from each of the `points` to the next. */
    straight(points: readonly Point[], isClosed?: boolean): Pen;
    circle(x: number, y: number, radius: number): Pen;
    /** A dot as wide as the line, where that has round ends. */
    dot(x: number, y: number): Pen;
    /** All that is written so far. Empty where nothing is. */
    readonly text: string;
}

/** A pen with nothing written yet. */
export function pen(): Pen {
    let text = "";
    let last = "";
    // Whether the last number has a point: then a next one that begins with a point needs no space before it.
    let hasPoint = false;
    // Where the pen is and where its line began, in tenths. Nothing that is rounded adds up like this.
    let [x, y, startX, startY] = [0, 0, 0, 0];

    const number = (tenths: number, isFirst: boolean) => {
        const written = short(tenths / 10);
        const isApart = isFirst || written.startsWith("-") || (hasPoint && written.startsWith("."));
        text += isApart ? written : ` ${written}`;
        hasPoint = written.includes(".");
    };
    const step = (letter: string, numbers: readonly number[]) => {
        const isNew = letter !== last;
        if (isNew) text += letter;
        numbers.forEach((tenths, at) => number(tenths, at === 0 && isNew));
        last = letter === "m" ? "l" : letter;
    };
    const to = (nextX: number, nextY: number) => {
        [x, y] = [nextX, nextY];
        return all;
    };

    const all: Pen = {
        get text() {
            return text;
        },
        move(toX, toY) {
            const [nextX, nextY] = [tenths(toX), tenths(toY)];
            step("m", [nextX - x, nextY - y]);
            [startX, startY] = [nextX, nextY];
            return to(nextX, nextY);
        },
        line(toX, toY) {
            const [nextX, nextY] = [tenths(toX), tenths(toY)];
            if (nextX === x && nextY === y) return all;
            if (nextY === y) step("h", [nextX - x]);
            else if (nextX === x) step("v", [nextY - y]);
            else step("l", [nextX - x, nextY - y]);
            return to(nextX, nextY);
        },
        bend(by, toX, toY) {
            const [nextX, nextY] = [tenths(toX), tenths(toY)];
            step("q", [tenths(by[0]) - x, tenths(by[1]) - y, nextX - x, nextY - y]);
            return to(nextX, nextY);
        },
        curve(first, second, toX, toY) {
            const [nextX, nextY] = [tenths(toX), tenths(toY)];
            const between = [first[0], first[1], second[0], second[1]].map(tenths);
            step("c", [between[0] - x, between[1] - y, between[2] - x, between[3] - y, nextX - x, nextY - y]);
            return to(nextX, nextY);
        },
        arc(radius, toX, toY, isClockwise = true, isLong = false) {
            const [nextX, nextY] = [tenths(toX), tenths(toY)];
            const wide = tenths(radius);
            step("a", [wide, wide, 0, isLong ? 10 : 0, isClockwise ? 10 : 0, nextX - x, nextY - y]);
            return to(nextX, nextY);
        },
        close() {
            text += "z";
            last = "z";
            return to(startX, startY);
        },
        soft(points, isClosed = false) {
            if (points.length < 3) return all.straight(points);
            const corners = points.map(([x, y]) => [tenths(x), tenths(y)] as const);
            const at = (nth: number) => corners[nth % corners.length];
            const [first, second] = [at(0), at(1)];
            const begin = isClosed ? [half(first[0] + second[0]), half(first[1] + second[1])] : first;
            all.move(begin[0] / 10, begin[1] / 10);
            // Each bend but the first goes on as smoothly as the last one ended, and that says where it bends to.
            let [bendX, bendY] = second;
            const count = isClosed ? corners.length : corners.length - 2;
            for (let nth = 1; nth <= count; nth += 1) {
                const next = at(nth + 1);
                const isEnd = !isClosed && nth === count;
                const endX = isEnd ? next[0] : half(bendX + next[0]);
                const endY = isEnd ? next[1] : half(bendY + next[1]);
                if (nth === 1) step("q", [bendX - x, bendY - y, endX - x, endY - y]);
                else step("t", [endX - x, endY - y]);
                [bendX, bendY] = [2 * endX - bendX, 2 * endY - bendY];
                to(endX, endY);
            }
            return isClosed ? all.close() : all;
        },
        straight(points, isClosed = false) {
            points.forEach(([x, y], nth) => (nth === 0 ? all.move(x, y) : all.line(x, y)));
            return isClosed ? all.close() : all;
        },
        circle: (x, y, radius) =>
            all
                .move(x - radius, y)
                .arc(radius, x + radius, y)
                .arc(radius, x - radius, y)
                .close(),
        dot: (x, y) => all.move(x, y).line(x + 0.1, y),
    };
    return all;
}

const tenths = (value: number): number => Math.round(value * 10);
const half = (value: number): number => Math.round(value / 2);

/** `value` as short as it can be written with so many `decimals`. */
export function short(value: number, decimals = 1): string {
    const times = 10 ** decimals;
    // What is nearly nothing is 0 and not -0.
    const text = String(Math.round(value * times) / times + 0);
    return text.replace(/^(-?)0\./, "$1.");
}

/** An element with what is `inside` of it. */
export function tag(name: string, says: Says, inside = ""): string {
    const said = Object.entries(says).map(([key, value]) => {
        if (value === undefined) return "";
        return ` ${key}='${typeof value === "number" ? short(value, 3) : value}'`;
    });
    return inside ? `<${name}${said.join("")}>${inside}</${name}>` : `<${name}${said.join("")}/>`;
}

/** The shapes that `drawn` is, or nothing where it has none. */
export const path = (drawn: Pen, says: Says): string => (drawn.text ? tag("path", { d: drawn.text, ...says }) : "");

/** A color in a gradient: how far on the way it is, from 0 to 1, and how much of it there is. */
export type Stop = readonly [at: number, color: string, much?: number];

const stopsOf = (stops: readonly Stop[]): string =>
    stops
        .map(([at, color, much]) => tag("stop", { offset: short(at, 2), "stop-color": color, "stop-opacity": much }))
        .join("");

/** The way from one color to another. */
export const blend = (first: string, second: string): readonly Stop[] => [
    [0, first],
    [1, second],
];

/** A gradient called `id` along the way from one place to another, or else from the top of each shape to its foot. */
export function graded(id: string, stops: readonly Stop[], from?: Point, to?: Point): string {
    const way = from && to && { x1: from[0], y1: from[1], x2: to[0], y2: to[1], gradientUnits: "userSpaceOnUse" };
    return tag("linearGradient", { id, ...(way ?? { x2: 0, y2: 1 }) }, stopsOf(stops));
}

/** A gradient called `id` from the middle of a circle outward, or else from the middle of each shape. */
export function radiant(id: string, stops: readonly Stop[], middle?: Point, radius?: number): string {
    const place = middle && { cx: middle[0], cy: middle[1], r: radius, gradientUnits: "userSpaceOnUse" };
    return tag("radialGradient", { id, ...place }, stopsOf(stops));
}

/** The light round something that shines, as a gradient called `id`: `much` in its middle, and none at its edge. */
export const glow = (id: string, color: string, much: number): string =>
    radiant(id, [
        [0, color, much],
        [0.3, color, much * 0.4],
        [1, color, 0],
    ]);

/** A whole drawing, so wide and so high. */
export const drawing = (wide: number, high: number, ...parts: readonly string[]): string =>
    `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${wide} ${high}'>${parts.join("")}</svg>`;
