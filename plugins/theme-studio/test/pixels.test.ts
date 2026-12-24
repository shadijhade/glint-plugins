// The pad for small signs: what a person draws on it, what becomes of the drawing, and the signs that are there.

import assert from "node:assert/strict";
import { test } from "node:test";
import { dice } from "../making/chance.ts";
import {
    BEGINS,
    chanceSign,
    drawnOn,
    emptyPad,
    flipped,
    type Ink,
    type Mirror,
    MIRRORS,
    moved,
    outlined,
    type Pad,
    padFrom,
    pictureOf,
    resized,
    svgOf,
    TOOLS,
    turned,
} from "../making/pixels.ts";

/** A pad as rows of letters: "#" for the ink "@text", "o" for any other, and a dot for nothing. */
function rowsOf({ size, cells }: Pad): string[] {
    const letters = cells.map((ink) => (ink === "@text" ? "#" : ink ? "o" : "."));
    return Array.from({ length: size }, (_, y) => letters.slice(y * size, (y + 1) * size).join(""));
}

/** A pad on which chance has painted each cell in one of the inks, or in none. */
function noise(size: number, inks: readonly Ink[], seed: number): Pad {
    const chance = dice(seed);
    return { size, cells: Array.from({ length: size * size }, () => chance.one([undefined, ...inks])) };
}

/** What is seen in each cell of a drawing: the ink of the last path that goes round it. */
function seenIn(svg: string, size: number): (Ink | undefined)[] {
    const cells = Array.from({ length: size * size }, (): Ink | undefined => undefined);
    for (const [, ink, path] of svg.matchAll(/<path fill='([^']+)' d='([^']+)'\/>/g)) {
        const rounds = cells.map(() => 0);
        let [x, y, startX, startY] = [0, 0, 0, 0];
        for (const [, step, numbers] of path.matchAll(/([Mhvz])([-\d ]*)/g)) {
            const [first, second] = numbers.split(" ").map(Number);
            if (step === "M") {
                [x, y, startX, startY] = [first, second, first, second];
                continue;
            }
            const toY = step === "v" ? y + first : step === "z" ? startY : y;
            for (let row = Math.min(y, toY); row < Math.max(y, toY); row += 1) {
                for (let column = x; column < size; column += 1) rounds[row * size + column] += Math.sign(toY - y);
            }
            [x, y] = [step === "h" ? x + first : step === "z" ? startX : x, toY];
        }
        rounds.forEach((many, at) => {
            if (many !== 0) cells[at] = ink;
        });
    }
    return cells;
}

/** The cells that have a side in common with the one at `at`, and what is on them. */
function beside({ size, cells }: Pad, at: number): { at: number; ink: Ink | undefined }[] {
    const [x, y] = [at % size, Math.floor(at / size)];
    const all = [
        [x, y - 1],
        [x + 1, y],
        [x, y + 1],
        [x - 1, y],
    ];
    return all.map(([x, y]) => {
        const isInside = x >= 0 && y >= 0 && x < size && y < size;
        return { at: y * size + x, ink: isInside ? cells[y * size + x] : undefined };
    });
}

test("a pen leaves no gaps, however fast it goes", () => {
    const line = [[0, 0.1] as const, [0.5, 0.1] as const, [1, 1] as const];
    assert.deepEqual(rowsOf(drawnOn(emptyPad(8), "pen", line, "@text", "none")), [
        "#####...",
        "....#...",
        ".....#..",
        ".....#..",
        "......#.",
        "......#.",
        ".......#",
        ".......#",
    ]);
});

test("a circle is round, and a fill stays inside it", () => {
    const line = [[0, 0] as const, [1, 1] as const];
    const circle = drawnOn(emptyPad(8), "circle", line, "@text", "none");
    assert.deepEqual(rowsOf(drawnOn(circle, "fill", [[0.5, 0.5]], "@accent", "none")), [
        "..####..",
        ".#oooo#.",
        "#oooooo#",
        "#oooooo#",
        "#oooooo#",
        "#oooooo#",
        ".#oooo#.",
        "..####..",
    ]);
});

test("what is drawn with a mirror looks the same in it", () => {
    const looks: Readonly<Record<Mirror, readonly ((pad: Pad) => Pad)[]>> = {
        none: [],
        sideways: [flipped],
        both: [flipped, (pad) => turned(turned(pad))],
        four: [turned],
        eight: [flipped, turned],
    };
    const ground = drawnOn(emptyPad(12), "fill", [[0, 0]], "@text", "none");
    const line = [[0.1, 0.2] as const, [0.6, 0.4] as const, [0.3, 0.35] as const];
    for (const { id: mirror } of MIRRORS) {
        for (const { id: tool } of TOOLS) {
            const pad = drawnOn(ground, tool, line, "@accent", mirror);
            assert.notDeepEqual(pad, ground, `${tool} does nothing`);
            for (const look of looks[mirror]) assert.deepEqual(look(pad), pad, `${tool}, ${mirror}`);
        }
    }
});

test("a sign that was turned, moved or made larger comes back as it was", () => {
    const before = JSON.stringify(BEGINS);
    for (const { id, pad } of BEGINS) {
        assert.deepEqual(turned(turned(turned(turned(pad)))), pad, id);
        assert.deepEqual(flipped(flipped(pad)), pad, id);
        assert.deepEqual(moved(moved(pad, 5, -20), -5, 20), pad, id);
        assert.deepEqual(resized(resized(pad, 32), 16), pad, id);
        outlined(pad, "@text");
        drawnOn(pad, "eraser", [[0.5, 0.5]], "@text", "eight");
    }
    assert.equal(JSON.stringify(BEGINS), before);
});

test("a drawing shows each cell in its ink, and is small enough for a theme", () => {
    const sizes = [8, 12, 16, 24, 32];
    const pads = [
        ...BEGINS.flatMap(({ pad }) => sizes.map((size) => resized(pad, size))),
        ...sizes.map((size) => noise(size, ["@text"], size)),
        ...sizes.map((size) => noise(size, ["@accent", "@second", "#ffffff"], size)),
        // Glint takes 64 KB for a drawing, and this is the longest that there can be.
        { size: 32, cells: Array.from({ length: 1024 }, (_, at) => `#${at.toString(16).padStart(6, "0")}`) },
    ];
    for (const pad of pads) {
        const svg = svgOf(pad);
        assert.deepEqual(seenIn(svg, pad.size), pad.cells);
        assert.ok(svg.length < 64 * 1024, `${svg.length} is too long`);
    }
});

test("the picture to draw on shows each cell in its color, and where the mirror is", () => {
    const heart = BEGINS[0].pad;
    const colors = (ink: Ink) => (ink.startsWith("#") ? ink : "#cc2244 to #cc2244 at 90");
    const [plain, halved] = (["none", "sideways"] as const).map((mirror) =>
        pictureOf(heart, 161, colors, { isDark: false, mirror }),
    );
    assert.deepEqual([plain.width, plain.height, plain.data.length], [161, 161, 161 * 161 * 4]);
    assert.ok(plain.data.every((part, at) => at % 4 !== 3 || part === 255));
    const at = heart.cells.indexOf("@red");
    const [x, y] = [at % 16, Math.floor(at / 16)].map((cell) => Math.round(((cell + 0.5) * 161) / 16));
    const pixel = (y * 161 + x) * 4;
    assert.deepEqual([...plain.data.slice(pixel, pixel + 3)], [0xcc, 0x22, 0x44]);
    const changed = new Set(halved.data.keys().filter((at) => halved.data[at] !== plain.data[at]));
    assert.deepEqual(new Set([...changed].map((at) => Math.floor(at / 4) % 161)), new Set([80]));
});

test("the signs to begin from are in few inks that go with every theme", () => {
    assert.ok(BEGINS.length >= 24 && BEGINS.length <= 30);
    assert.equal(new Set(BEGINS.map(({ id }) => id)).size, BEGINS.length);
    const known = /^(#[\da-f]{6}|@(accent|quiet|red|orange|yellow|green|teal|blue|purple|pink))$/;
    for (const { id, pad } of BEGINS) {
        const inks = [...new Set(pad.cells)].filter((ink) => ink !== undefined);
        assert.deepEqual([pad.size, pad.cells.length], [16, 256], id);
        assert.ok(inks.length >= 2 && inks.length <= 5, `${id} has ${inks.length} inks`);
        assert.ok(inks.every((ink) => known.test(ink)) && inks.some((ink) => ink.startsWith("@")), id);
    }
});

test("a sign by chance is one thing with an outline, the same on both sides", () => {
    for (const inks of [["#1e1a2b", "@accent", "@teal", "@yellow", "#ffffff"], ["@text", "@accent"], ["@text"]]) {
        const signs = Array.from({ length: 300 }, (_, seed) => chanceSign(seed, inks));
        assert.deepEqual(signs[7], chanceSign(7, inks));
        assert.ok(new Set(signs.map((sign) => sign.cells.join())).size > 200, "too few that differ");
        for (const [seed, sign] of signs.entries()) {
            assert.deepEqual(flipped(sign), sign, `${seed}`);
            const drawn = [...sign.cells.keys()].filter((at) => sign.cells[at]);
            const found = new Set([drawn[0]]);
            for (const at of found) beside(sign, at).forEach((next) => next.ink && found.add(next.at));
            assert.equal(found.size, drawn.length, `${seed} is in parts`);
            const rim = drawn.filter((at) => beside(sign, at).some(({ ink }) => !ink));
            assert.ok(
                rim.every((at) => sign.cells[at] === inks[0]),
                `${seed} has a gap in its outline`,
            );
            assert.ok(
                drawn.every((at) => inks.includes(sign.cells[at] ?? "")),
                `${seed} has an ink of its own`,
            );
        }
    }
});

test("a picture is on the pad with all that is seen of it, in the middle and in its own colors", () => {
    const [width, height] = [120, 60];
    const data = new Uint8ClampedArray(width * height * 4);
    // Red on the left half and blue on the right one, with nothing to see on its first and last 10 rows.
    for (let at = 600 * 2; at < (height - 10) * width; at += 1) {
        data.set(at % width < 60 ? [214, 32, 24, 255] : [30, 90, 200, 255], at * 4);
    }
    const pad = padFrom({ data, width, height }, 12)!;
    const row = (y: number) => pad.cells.slice(y * 12, y * 12 + 12);
    assert.deepEqual([row(0), row(11)], [Array(12).fill(undefined), Array(12).fill(undefined)]);
    assert.deepEqual(row(5), [...Array(6).fill("#d62018"), ...Array(6).fill("#1e5ac8")]);
    assert.equal(padFrom({ data: new Uint8ClampedArray(64), width: 4, height: 4 }, 12), undefined);
});
