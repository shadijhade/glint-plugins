// What is seen at a place of the wheel is the color that a handle there has.

import assert from "node:assert/strict";
import { test } from "node:test";
import { dice } from "../making/chance.ts";
import { colorOf, rgbOf, strongest, wayRound } from "../making/color.ts";
import { colorAt, drawnWheel, placeOf } from "../making/wheel.ts";

const lights = [0.2, 0.45, 0.6, 0.75, 0.9];

function near(one: number, other: number, by = 0.001) {
    assert.ok(Math.abs(one - other) <= by, `${one} is not ${other}`);
}

test("a handle is where its color is", () => {
    const { between } = dice(1);
    for (const l of lights) {
        for (let time = 0; time < 60; time += 1) {
            const h = between(0, 360);
            const color = { l, c: strongest(l, h) * between(0.05, 1), h };
            const { across, down } = placeOf(color);
            const back = colorAt(across, down, l);
            assert.equal(back.l, l);
            near(back.c, color.c);
            near(wayRound(h, back.h), 0, 0.1);
        }
    }
});

test("each pixel has the color that is there", () => {
    const { next } = dice(2);
    for (const l of lights) {
        const { data, width, height } = drawnWheel(200, l);
        assert.deepEqual([width, height, data.length], [200, 200, 160_000]);
        for (let time = 0; time < 300; time += 1) {
            const [turn, far] = [next() * 2 * Math.PI, next() * 98];
            const [x, y] = [Math.floor(100 + far * Math.cos(turn)), Math.floor(100 + far * Math.sin(turn))];
            const [red, green, blue, alpha] = data.subarray((y * 200 + x) * 4);
            const color = rgbOf(colorOf(colorAt((x + 0.5) / 200, (y + 0.5) / 200, l)));
            [red, green, blue].forEach((part, at) => near(part, color[at] * 255, 5));
            assert.equal(alpha, 255);
        }
    }
});

test("one sees through what is outside, and the edge is smooth", () => {
    const { data } = drawnWheel(120, 0.7);
    const alphas = data.filter((_, at) => at % 4 === 3);
    assert.deepEqual([alphas[0], alphas[119], alphas[120 * 60 + 60]], [0, 0, 255]);
    const part = alphas.filter((alpha) => alpha > 0 && alpha < 255).length;
    assert.ok(part > 200 && part < 900, `${part} pixels are at the edge`);
});

test("outside of the wheel is the nearest color on its edge", () => {
    const outside = colorAt(1.4, 0.5, 0.6);
    assert.deepEqual(outside, colorAt(1, 0.5, 0.6));
    near(outside.c, strongest(0.6, 0));
});

test("a light has the same picture after many others", () => {
    const before = drawnWheel(60, 0.61).data;
    for (let l = 0.1; l < 0.9; l += 0.05) drawnWheel(60, l);
    assert.deepEqual(drawnWheel(60, 0.61).data, before);
});
