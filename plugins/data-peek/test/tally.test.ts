// Tests the facts about columns.

import assert from "node:assert/strict";
import { test } from "node:test";
import { counterOf, type Tally } from "../data/tally.ts";
import type { Cell } from "../data/values.ts";

/** What is said of a column with these values, which come one by one. */
function tallyOf(values: readonly Cell[]): Tally {
    const counter = counterOf([{ name: "value", type: "", affinity: "none" }]);
    for (const value of values) counter.add([[value]]);
    return counter.tallies()[0];
}

const frequentOf = (tally: Tally) => tally.frequent.map(({ value, count }) => [value, count]);

test("empty values are counted, and an empty text is one of them", () => {
    const { empty, different, isMore, least, greatest, mean } = tallyOf([null, "", "x", null]);
    assert.deepEqual([empty, different, isMore, least, greatest, mean], [3, 1, false, "x", "x", undefined]);
});

test("a column without any value has neither a least one nor a mean", () => {
    const tally = tallyOf([]);
    assert.deepEqual(
        [tally.empty, tally.different, tally.least, tally.greatest, tally.mean],
        [0, 0, null, null, undefined],
    );
    assert.deepEqual(frequentOf(tally), []);
});

test("numbers have a least and a greatest one and a mean, however they are written", () => {
    const tally = tallyOf([3n, 1.5, { decimal: "10.50" }, -2n, null]);
    assert.deepEqual([tally.least, tally.greatest, tally.mean], [-2n, { decimal: "10.50" }, 3.25]);
    assert.equal(tallyOf([2n ** 62n, 2n ** 62n + 1n]).greatest, 2n ** 62n + 1n);
});

test("texts, dates and yes or no have an order, and pictures and nested values have none", () => {
    assert.deepEqual([tallyOf(["b", "a"]).least, tallyOf(["2026-02-01", "2026-10-01"]).greatest], ["a", "2026-10-01"]);
    assert.equal(tallyOf([true, false]).least, false);
    assert.equal(tallyOf([Uint8Array.of(1), Uint8Array.of(2)]).least, null);
    assert.equal(tallyOf([{ json: "[1]" }, { json: "[2]" }]).greatest, null);
});

test("the values that are there more than once come with how often, the most frequent ones first", () => {
    const tally = tallyOf(["a", "b", "b", "c", "a", "b", null, null]);
    assert.deepEqual(frequentOf(tally), [
        ["b", 3],
        ["a", 2],
    ]);
    assert.equal(tally.different, 3);
    // 1 and 1.0 are the same number, and "1" is a text.
    assert.deepEqual(frequentOf(tallyOf([1n, 1, "1"])), [[1n, 2]]);
    assert.deepEqual(frequentOf(tallyOf([Uint8Array.of(7), Uint8Array.of(7)])), [[Uint8Array.of(7), 2]]);
    assert.equal(tallyOf(Array.from({ length: 256 }, (_, byte) => Uint8Array.of(byte))).different, 256);
});

test("a column with too many different values says that there are more, and leaves the memory to the others", () => {
    const counter = counterOf([
        { name: "text", type: "", affinity: "text" },
        { name: "kind", type: "", affinity: "text" },
    ]);
    const long = "x".repeat(1 << 20);
    for (let row = 0; row < 150; row += 1) counter.add([[`${row}${long}`, row % 2 ? "odd" : "even"]]);
    const [text, kind] = counter.tallies();
    assert.ok(text.isMore && text.different < 150);
    assert.deepEqual(frequentOf(text), []);
    assert.deepEqual([kind.isMore, kind.different, kind.frequent.length], [false, 2, 2]);
    assert.equal(counter.rows(), 150);
});
