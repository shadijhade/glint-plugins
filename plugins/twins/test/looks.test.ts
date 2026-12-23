// Tests how alike pictures are. In a test Glint draws nothing, so these are painted here, pixel by pixel.

import assert from "node:assert/strict";
import { test } from "node:test";
import { likeness, lookOf, read, SAME, SIDE, written } from "../finding/looks.ts";

/** What a painter gives for a point, whose places go from 0 to 1: red, green, blue, and how solid it is from 0 to 1. */
type Color = [red: number, green: number, blue: number, solid?: number];
type Painter = (across: number, down: number) => Color;

function painted(paint: Painter) {
    const data = new Uint8ClampedArray(4 * SIDE * SIDE);
    for (let at = 0; at < SIDE * SIDE; at += 1) {
        const [red, green, blue, solid = 1] = paint((at % SIDE) / SIDE, Math.floor(at / SIDE) / SIDE);
        data.set([red, green, blue, 255 * solid], 4 * at);
    }
    return lookOf({ data, width: SIDE, height: SIDE });
}

/** A sun at some place over hills, and nothing but clouds. */
const hills =
    (sun: number): Painter =>
    (across, down) => {
        const isSun = Math.hypot(across - sun, down - 0.25) < 0.12;
        const isHill = down > 0.6 + 0.15 * Math.sin(9 * across);
        if (isSun) return [250, 220, 90];
        return isHill ? [40, 90 + 60 * across, 50] : [90, 140, 200 + 50 * down];
    };
const clouds: Painter = (across, down) => {
    const light = 160 + 60 * Math.sin(7 * across + 3 * down) * Math.cos(11 * down - 2 * across);
    return [light, light, light + 20];
};

/** The same, as a worse JPEG has it: with small faults everywhere. */
const worse =
    (paint: Painter, fault: number): Painter =>
    (across, down) => {
        const [red, green, blue] = paint(across, down);
        const off = fault * Math.sin(977 * across + 1_409 * down);
        return [red + off, green + off, blue - off];
    };

test("a photo is like itself in a worse quality, and not like another one", () => {
    const photo = painted(hills(0.3));
    assert.equal(likeness(photo, photo), 100);
    assert.ok(likeness(photo, painted(worse(hills(0.3), 12))) > 85);
    assert.ok(likeness(photo, painted(clouds)) < 55);
});

test("a picture isn't like one that has the same colors in other shapes", () => {
    const stripes = (place: number): Color => {
        const light = 128 + 100 * Math.sin(8 * Math.PI * place);
        return [light, light, light];
    };
    const upright = painted((across) => stripes(across));
    assert.ok(
        likeness(
            upright,
            painted((_, down) => stripes(down)),
        ) < 5,
    );
    // The same stripes, but dark where the others are light.
    assert.ok(
        likeness(
            upright,
            painted((across) => stripes(across + 0.125)),
        ) < 5,
    );
});

test("pictures are as alike as the share of their waves that both have", () => {
    const colors = new Uint8Array(48);
    const one = { waves: Uint32Array.of(0xffff_ffff, 0b1011), count: 35, colors };
    const other = { waves: Uint32Array.of(0xffff_0000, 0b1110), count: 19, colors };
    // Of 54 waves, 18 are only in one of them.
    assert.equal(Math.round(likeness(one, other)), 67);
    assert.equal(likeness(one, other, 70), 0);
});

test("the next photo of a burst is like it, but isn't taken for the same one", () => {
    const photo = painted(hills(0.3));
    assert.ok(likeness(photo, painted(worse(hills(0.3), 12))) >= SAME);
    // The sun has gone on, or the hand has moved by a hundredth of the picture.
    const moved: Painter = (across, down) => hills(0.3)(across + 0.01, down);
    for (const next of [hills(0.33), moved]) {
        const like = likeness(photo, painted(next));
        assert.ok(like > 60 && like < SAME, `${like}`);
    }
});

test("pictures of one plain color aren't alike when the colors are far apart", () => {
    const plain = (...color: Color) => painted(() => color);
    assert.equal(likeness(plain(200, 30, 30), plain(200, 30, 30)), 100);
    assert.ok(likeness(plain(200, 30, 30), plain(30, 30, 200)) < 60);
});

test("what is see-through is looked at on white, whatever color is under it", () => {
    const onNothing: Painter = (across) => (across < 0.5 ? [0, 0, 0, 0] : [20, 80, 160]);
    const onWhite: Painter = (across) => (across < 0.5 ? [255, 255, 255] : [20, 80, 160]);
    assert.equal(likeness(painted(onNothing), painted(onWhite)), 100);
});

test("a look is the same after it was kept as a text", () => {
    const look = painted(hills(0.6));
    assert.deepEqual(read(written(look)), look);
    assert.equal(written(look).length, 108);
});
