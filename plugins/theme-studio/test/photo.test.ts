// The colors that are found in a picture are those that one remembers of it, and each way to see them as a theme is a
// whole one that can be read.

import assert from "node:assert/strict";
import { test } from "node:test";
import { dice } from "../making/chance.ts";
import { pairs, ready } from "../making/check.ts";
import { colorOf, distance } from "../making/color.ts";
import { underFiles } from "../making/modes.ts";
import { type Main, mainColors, type Pixels, READINGS } from "../making/photo.ts";
import type { Theme } from "../making/theme.ts";
import { seenOf } from "./seen.ts";

type Pixel = readonly [red: number, green: number, blue: number, opacity: number];

/** A picture of 120 by 90 pixels, each as `paint` says. */
function picture(paint: (x: number, y: number) => Pixel): Pixels {
    const [width, height] = [120, 90];
    const data = new Uint8ClampedArray(width * height * 4);
    for (let at = 0; at < width * height; at += 1) data.set(paint(at % width, Math.floor(at / width)), at * 4);
    return { data, width, height };
}

const AIR: Pixel = [255, 0, 255, 0];
const RED: Pixel = [214, 32, 24, 255];

test("a small red boat on a gray sea is one of the colors", () => {
    const isBoat = (x: number, y: number) => x >= 56 && x < 64 && y >= 50 && y < 54;
    const sea = picture((x, y) => (isBoat(x, y) ? RED : [150 - y, 156 - y, 160 - y, 255]));
    const colors = mainColors(sea);
    const boat = colors.find(({ color }) => distance(color, "#d62018") < 0.02);
    assert.ok(boat && boat.share < 0.01, JSON.stringify(colors));
    assert.ok(colors[0].share > 0.2);
});

test("a poster has its own colors and no others, the largest first, and what is see-through has none", () => {
    const poster = picture((x, y) =>
        y < 20 ? AIR : x < 60 ? [240, 232, 214, 255] : x < 100 ? [30, 78, 156, 255] : RED,
    );
    const colors = mainColors(poster);
    assert.deepEqual(
        colors.map(({ share }) => share.toFixed(3)),
        ["0.500", "0.333", "0.167"],
    );
    ["#f0e8d6", "#1e4e9c", "#d62018"].forEach((color, at) => assert.ok(distance(colors[at].color, color) < 0.01));
    assert.deepEqual(mainColors(picture(() => AIR)), []);
});

test("the same picture gives the same colors, and no more of them than are asked for", () => {
    const noise = () => {
        const { whole } = dice(3);
        return picture(() => [whole(0, 255), whole(0, 255), whole(0, 255), 255]);
    };
    const colors = mainColors(noise());
    assert.deepEqual(mainColors(noise()), colors);
    assert.ok(Math.abs(colors.reduce((sum, { share }) => sum + share, 0) - 1) < 1e-9);
    assert.deepEqual([colors.length, mainColors(noise(), 3).length], [6, 3]);
});

/** Up to six colors, some of them grays, black or white. */
function anyColors(seed: number): Main[] {
    const { next, whole, does } = dice(seed);
    return Array.from({ length: whole(0, 6) }, () => ({
        color: colorOf({ l: next() * 1.2 - 0.1, c: does(0.3) ? 0 : next() * 0.3, h: next() * 360 }),
        share: next(),
    }));
}

/** What `theme` lacks or can't be read in, on the sides that it is seen on. */
function faultsOf(theme: Theme): string[] {
    const seen = { light: seenOf(theme, false), dark: seenOf(theme, true) };
    const sides = theme.mode === "dark" ? [seen.dark] : theme.mode === "light" ? [seen.light] : [seen.light, seen.dark];
    const [under] = underFiles(theme);
    const unread = sides.flatMap((seen) => pairs(seen, under)).filter(({ ratio, least }) => ratio < least);
    const lacking = ready(theme, seen).filter(({ isDone }) => !isDone);
    return [...unread, ...lacking].map(({ id }) => id).filter((id) => !["author", "about", "tags"].includes(id));
}

test("each way to see a picture is a whole theme that can be read, whatever its colors are", () => {
    for (let seed = 0; seed < 150; seed += 1) {
        const colors = anyColors(seed);
        for (const { id, make } of READINGS) {
            const theme = make(colors, "Any");
            assert.deepEqual(faultsOf(theme), [], `${id}, seed ${seed}`);
            assert.deepEqual(make(colors, "Any"), theme);
        }
    }
});
