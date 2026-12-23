// Tests what paths say about each other. Drives are here, as those of a test have no backslash at their end.

import assert from "node:assert/strict";
import { test } from "node:test";
import { folderOf, from, isIn } from "../paths.ts";

test("a drive is the folder of what is right on it, and is in none itself", () => {
    assert.deepEqual(["E:\\shop\\api", "E:\\shop", "E:\\"].map(folderOf), ["E:\\shop", "E:\\", ""]);
    assert.ok(isIn("E:\\shop", "E:\\"));
    assert.equal(from("E:\\", "E:\\shop\\api"), "shop\\api");
    assert.equal(from("E:\\", "E:\\"), "E:\\");
});

test("a folder isn't in another one whose name only begins the same", () => {
    assert.ok(!isIn("E:\\shop-api", "E:\\shop"));
    assert.ok(!isIn("E:\\shop", "E:\\shop"));
});
