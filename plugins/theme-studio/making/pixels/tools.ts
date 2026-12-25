// What a person draws on a pad with: the tools, and the mirrors that draw along in other places.

import type { Sign } from "glint";
import { besides, type Ink, inkAt, type Pad, padOf } from "./pad.ts";

/** Which other cells are drawn along with one. */
export type Mirror = "none" | "sideways" | "both" | "four" | "eight";

/** The mirrors to choose from, the plainest first. */
export const MIRRORS: readonly { id: Mirror; label: string }[] = [
    { id: "none", label: "No mirror" },
    { id: "sideways", label: "Two halves" },
    { id: "both", label: "Four quarters" },
    { id: "four", label: "Pinwheel" },
    { id: "eight", label: "Snowflake" },
];

/** What a drag over the pad does. */
export type Tool = "pen" | "eraser" | "fill" | "line" | "rectangle" | "circle";

/** The tools to choose from, each with the name of its sign. */
export const TOOLS: readonly { id: Tool; label: string; icon: Sign }[] = [
    { id: "pen", label: "Pen", icon: "pencil" },
    { id: "eraser", label: "Eraser", icon: "eraser" },
    { id: "fill", label: "Fill", icon: "paint-bucket" },
    { id: "line", label: "Line", icon: "slash" },
    { id: "rectangle", label: "Rectangle", icon: "square" },
    { id: "circle", label: "Circle", icon: "circle" },
];

/** A place on the pad from 0 to 1, from the left and from the top. */
type Place = readonly [across: number, down: number];

type Cell = readonly [x: number, y: number];

/** The cell at a place. One beyond the edge is drawn at the edge. */
function cellAt([across, down]: Place, size: number): Cell {
    const within = (part: number) => Math.min(size - 1, Math.max(0, Math.floor(part * size)));
    return [within(across), within(down)];
}

/** The cells that are drawn along with one, itself with them. */
function mirrored([x, y]: Cell, size: number, mirror: Mirror): Cell[] {
    const last = size - 1;
    const turns = (x: number, y: number): Cell[] => [
        [x, y],
        [last - y, x],
        [last - x, last - y],
        [y, last - x],
    ];
    switch (mirror) {
        case "none":
            return [[x, y]];
        case "sideways":
            return [
                [x, y],
                [last - x, y],
            ];
        case "both":
            return [
                [x, y],
                [last - x, y],
                [x, last - y],
                [last - x, last - y],
            ];
        case "four":
            return turns(x, y);
        case "eight":
            return [...turns(x, y), ...turns(last - x, y)];
    }
}

/** The cells on the straight way from one to another, without gaps. */
function between([fromX, fromY]: Cell, [toX, toY]: Cell): Cell[] {
    const steps = Math.max(Math.abs(toX - fromX), Math.abs(toY - fromY));
    return Array.from({ length: steps + 1 }, (_, step) => {
        const far = step / Math.max(1, steps);
        return [Math.round(fromX + (toX - fromX) * far), Math.round(fromY + (toY - fromY) * far)];
    });
}

/** The outer cells of a shape in the box between two cells. `isIn` says what belongs to it, from -1 to 1 each way. */
function edgeOf([fromX, fromY]: Cell, [toX, toY]: Cell, isIn: (across: number, down: number) => boolean): Cell[] {
    const [left, top] = [Math.min(fromX, toX), Math.min(fromY, toY)];
    const [wide, high] = [Math.abs(toX - fromX) + 1, Math.abs(toY - fromY) + 1];
    const has = ([x, y]: Cell) => isIn(((x - left + 0.5) / wide) * 2 - 1, ((y - top + 0.5) / high) * 2 - 1);
    const box = Array.from({ length: wide * high }, (_, at): Cell => [left + (at % wide), top + Math.floor(at / wide)]);
    return box.filter((cell) => has(cell) && !besides(...cell).every(has));
}

/** The cells of one ink that hang together with this one. */
function joined(pad: Pad, start: Cell): Cell[] {
    const ink = inkAt(pad, ...start);
    const seen = new Set<number>();
    const found: Cell[] = [];
    const next = [start];
    for (let cell = next.pop(); cell; cell = next.pop()) {
        const [x, y] = cell;
        const isOutside = x < 0 || y < 0 || x >= pad.size || y >= pad.size;
        if (isOutside || seen.has(y * pad.size + x) || inkAt(pad, x, y) !== ink) continue;
        seen.add(y * pad.size + x);
        found.push(cell);
        next.push(...besides(x, y));
    }
    return found;
}

/** The cells that a tool goes over, before any mirror. */
function drawn(tool: Exclude<Tool, "fill">, cells: readonly Cell[]): Cell[] {
    const [from, to] = [cells[0], cells[cells.length - 1]];
    switch (tool) {
        case "pen":
        case "eraser":
            return cells.flatMap((cell, at) => between(cells[Math.max(0, at - 1)], cell));
        case "line":
            return between(from, to);
        case "rectangle":
            return edgeOf(from, to, (across, down) => Math.max(Math.abs(across), Math.abs(down)) <= 1);
        case "circle":
            return edgeOf(from, to, (across, down) => Math.hypot(across, down) <= 1);
    }
}

/**
 * `pad` with what a drag has drawn on it. `line` has the places that the pointer went over, from 0 to 1 on the pad: the
 * pen and the eraser take every cell on the way, a line, a rectangle and a circle go from the first place to the last,
 * and a fill begins at the first.
 */
export function drawnOn(pad: Pad, tool: Tool, line: readonly Place[], ink: Ink, mirror: Mirror): Pad {
    if (line.length === 0) return pad;
    const { size } = pad;
    const cells = line.map((place) => cellAt(place, size));
    const along = (cell: Cell) => mirrored(cell, size, mirror);
    const all =
        tool === "fill" ? along(cells[0]).flatMap((cell) => joined(pad, cell)) : drawn(tool, cells).flatMap(along);
    const painted = new Set(all.map(([x, y]) => y * size + x));
    const wet = tool === "eraser" ? undefined : ink;
    return padOf(size, (x, y) => (painted.has(y * size + x) ? wet : inkAt(pad, x, y)));
}
