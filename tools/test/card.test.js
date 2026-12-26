// What a plugin needs for its card in the marketplace.

import assert from "node:assert/strict";
import { test } from "node:test";
import { cardFaults } from "../lib/card.js";
import { PICTURE, manifestOf } from "./scratch.js";

const FILES = new Map([["pictures/1.png", PICTURE]]);

test("a plugin has a picture", () => {
    const manifest = manifestOf("word-count");
    assert.deepEqual(cardFaults({ manifest, files: FILES }), []);
    // One elsewhere, or in the README alone, isn't on the card.
    const elsewhere = new Map([["picture.png", PICTURE]]);
    for (const files of [new Map(), elsewhere]) {
        const [{ text }, ...others] = cardFaults({ manifest, files });
        assert.match(text, /^It has no picture\. Put one of the plugin at work into the folder `pictures`/);
        assert.deepEqual(others, []);
    }
});

test("a description fits on the card, and fills it", () => {
    const found = (description) => cardFaults({ manifest: { description }, files: FILES }).map(({ text }) => text);
    for (const length of [60, 140]) assert.deepEqual(found("a".repeat(length)), []);
    assert.deepEqual(found("a".repeat(59)), [
        "`description` has 59 characters, and needs at least 60. Say what the plugin does, and what it is good for",
    ]);
    assert.deepEqual(found("a".repeat(141)), [
        "`description` has 141 characters, and there is room for 140 on its card",
    ]);
    // What nobody sees doesn't count, and one sign is one, however many bytes it has.
    assert.match(found(`Counts${" ".repeat(80)}words`)[0], /has 12 characters/);
    assert.deepEqual(found("🦊".repeat(140)), []);
    // The check of plugin.json says these.
    for (const description of [undefined, 3]) assert.deepEqual(found(description), []);
    assert.deepEqual(cardFaults({ manifest: undefined, files: FILES }), []);
});
