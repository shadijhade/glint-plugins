// The colors: what is reckoned here is what a screen shows and an eye sees.

import assert from "node:assert/strict";
import { test } from "node:test";
import {
    changed,
    colorOf,
    contrast,
    distance,
    eachOf,
    fillOf,
    hexOf,
    isDark,
    lchOf,
    middle,
    mixed,
    readable,
    rgbOf,
    strongest,
    textOf,
    wayRound,
} from "../making/color.ts";
import { dice } from "../making/chance.ts";

const near = (one: number, other: number, by = 0.002) =>
    assert.ok(Math.abs(one - other) <= by, `${one} is not ${other}`);

test("a color is known by its light, its strength and its place on the wheel", () => {
    // As Björn Ottosson and the CSS Color specification have them.
    const red = lchOf("#ff0000");
    near(red.l, 0.628);
    near(red.c, 0.2577);
    near(red.h, 29.23, 0.05);
    assert.deepEqual([lchOf("#ffffff").h, hexOf(rgbOf("#1b2430"))], [0, "#1b2430"]);
    near(lchOf("#ffffff").l, 1);
});

test("each color comes back as it was", () => {
    const throws = dice(7);
    for (let time = 0; time < 400; time += 1) {
        const color = hexOf([throws.next(), throws.next(), throws.next()]);
        const [was, is] = [rgbOf(color), rgbOf(colorOf(lchOf(color)))];
        was.forEach((part, at) => near(part, is[at], 0.0045));
    }
});

test("a color that no screen has is as strong as one can be", () => {
    const strong = lchOf(colorOf({ l: 0.7, c: 0.4, h: 150 }));
    near(strong.l, 0.7, 0.01);
    near(strong.h, 150, 1.5);
    near(strong.c, strongest(0.7, 150), 0.004);
});

test("what can't be read is changed as little as it needs", () => {
    assert.equal(readable("#111111", ["#ffffff"]), "#111111");
    const gray = readable("#999999", ["#ffffff"]);
    assert.ok(contrast(gray, "#ffffff") >= 4.5 && contrast(gray, "#ffffff") < 4.75);
    const blue = readable("#2233aa", ["#101820", "#182430"]);
    assert.ok(contrast(blue, "#182430") >= 4.5);
    near(wayRound(lchOf("#2233aa").h, lchOf(blue).h), 0, 4);
    // Nothing is read well on both, so it is what is read best.
    assert.ok(["#ffffff", "#000000"].includes(readable("#808080", ["#ffffff", "#000000", "#777777"], 7)));
});

test("grounds of two colors keep their way", () => {
    assert.deepEqual(fillOf("#1b2430 to #402040 at 90"), { from: "#1b2430", to: "#402040", at: 90 });
    assert.deepEqual(fillOf("#1b2430 to #402040"), { from: "#1b2430", to: "#402040", at: 180 });
    assert.equal(textOf({ from: "#1b2430", to: "#402040", at: 180 }), "#1b2430 to #402040");
    assert.equal(
        eachOf("#1b2430 to #402040 at 45", () => "#000000"),
        "#000000",
    );
    assert.equal(
        eachOf("#ffffff to #000000 at 45", (color) => changed(color, () => ({ l: 0.5 }))),
        "#636363",
    );
    assert.equal(middle("#abcdef"), "#abcdef");
});

test("there is no gray between two colors, and black is far from white", () => {
    assert.ok(lchOf(mixed("#ff0000", "#ffff00", 0.5)).c > 0.14);
    near(distance("#000000", "#ffffff"), 1);
    assert.deepEqual([isDark("#1b2430"), isDark("#e8e4da")], [true, false]);
});
