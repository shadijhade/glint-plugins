// The handles of the wheel stand as their rule says, and the others go with the one that is dragged.

import assert from "node:assert/strict";
import { test } from "node:test";
import { dice } from "../making/chance.ts";
import { colorOf, distance, type Lch, strongest, wayRound } from "../making/color.ts";
import { arranged, HARMONIES, moved, nearest, standing, strengthOf } from "../making/harmony.ts";
import { placeOf } from "../making/wheel.ts";

const [free, together] = HARMONIES;
const rules = HARMONIES.filter(({ turns }) => turns.length > 0);

const near = (one: number, other: number, about: string) => assert.ok(Math.abs(one - other) < 0.001, about);

/** A color that is no gray, neither very light nor very dark. */
function anyColor(seed: number): Lch {
    const { between } = dice(seed);
    const [l, h] = [between(0.35, 0.85), between(0, 360)];
    return { l, c: strongest(l, h) * between(0.3, 1), h };
}

test("five colors begin with the first, and stand as the rule says", () => {
    for (const harmony of rules) {
        for (let seed = 1; seed <= 40; seed += 1) {
            const first = anyColor(seed);
            const five = arranged(first, harmony);
            assert.deepEqual([five.length, harmony.turns.length, five[0]], [5, 5, first]);
            five.forEach(({ l, c, h }, at) => {
                near(wayRound(first.h + harmony.turns[at], h), 0, `${harmony.id}, handle ${at}`);
                assert.ok(at === 0 || (l > 0.45 && l < 0.95 && c <= strongest(l, h)), `${harmony.id}, handle ${at}`);
            });
        }
    }
});

test("the four others can be told apart, also where all are of one color", () => {
    for (const harmony of rules) {
        for (let seed = 1; seed <= 40; seed += 1) {
            const others = arranged(anyColor(seed), harmony).slice(1).map(colorOf);
            others.forEach((color, at) => {
                for (const other of others.slice(at + 1)) assert.ok(distance(color, other) > 0.04, `${color} ${other}`);
            });
        }
    }
});

test("the others turn with the handle that is dragged, and get paler with it", () => {
    for (const harmony of rules) {
        for (const which of [0, 1, 2, 3, 4]) {
            const before = arranged(anyColor(which + 1), harmony);
            const was = before[which];
            const h = was.h + 100;
            const after = moved(before, which, { c: (strongest(was.l, h) * strengthOf(was)) / 2, h }, harmony);
            after.forEach((point, at) => {
                near(wayRound(before[at].h + 100, point.h), 0, `${harmony.id}, handle ${at}`);
                near(strengthOf(point), strengthOf(before[at]) / 2, `${harmony.id}, handle ${at}`);
                assert.equal(point.l, before[at].l);
            });
        }
    }
});

test("a free handle takes no other with it, and what is given stays as it was", () => {
    const before = arranged(anyColor(7), free);
    const copy = structuredClone(before);
    const after = moved(before, 2, { c: 0.1, h: -10 }, free);
    assert.deepEqual(after, before.with(2, { l: before[2].l, c: 0.1, h: 350 }));
    assert.deepEqual(before, copy);
});

test("where all turn as one, they stay as far apart as they were", () => {
    const before = arranged(anyColor(7), free);
    const after = moved(before, 1, { c: before[1].c, h: before[1].h + 100 }, together);
    after.forEach((point, at) => {
        near(wayRound(before[at].h + 100, point.h), 0, `handle ${at}`);
        assert.equal(point.l, before[at].l);
    });
});

test("by another rule the handle that is held stays, and each can be taken", () => {
    for (const harmony of rules) {
        for (const which of [0, 1, 2, 3, 4]) {
            const before = arranged(anyColor(which + 1), free);
            const after = standing(before, which, harmony);
            near(distance(colorOf(after[which]), colorOf(before[which])), 0, `${harmony.id}, handle ${which}`);
            const places = after.map(placeOf);
            places.forEach((one, at) => {
                const others = places
                    .slice(at + 1)
                    .map((other) => Math.hypot(one.across - other.across, one.down - other.down));
                assert.ok(
                    others.every((far) => far > 0.03),
                    `${harmony.id}, handle ${at}: ${others}`,
                );
            });
        }
    }
});

test("a gray can be dragged into color, and its others have color still", () => {
    const [gray, ...others] = arranged({ l: 0.6, c: 0, h: 0 }, rules[1]);
    const after = moved([gray, ...others], 0, { c: 0.1, h: 200 }, rules[1]);
    after.slice(1).forEach((point, at) => near(strengthOf(point), strengthOf(others[at]), `handle ${at + 1}`));
});

test("five colors tell which rule they follow", () => {
    for (let seed = 1; seed <= 40; seed += 1) {
        for (const harmony of [free, ...rules]) assert.equal(nearest(arranged(anyColor(seed), harmony)).id, harmony.id);
        const { between } = dice(seed);
        const about = arranged(anyColor(seed), rules[4]).map((color) => ({ ...color, h: color.h + between(-6, 6) }));
        assert.equal(nearest(about).id, rules[4].id);
    }
});
