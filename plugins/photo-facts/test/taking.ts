// Takes facts out of photos that the tests have made, as a person does it.

import assert from "node:assert/strict";
import { startGlint } from "glint/test";
import plugin from "../main.ts";
import { latin, type Bytes } from "../photo/bytes.ts";
import manifest from "../plugin.json" with { type: "json" };
import { HAMBURG } from "./making.ts";
import { PHOTO } from "./showing.ts";

/** What a photo is after one of the two ways to take facts out of it. */
export async function without(way: "place" | "all", bytes: Bytes, path = PHOTO): Promise<Bytes> {
    const glint = await startGlint({ plugin, manifest, files: { [path]: bytes } });
    const page = await glint.run("Take out facts…", path);
    await page.fill("way", way);
    await page.press("Save 1 copy");
    assert.deepEqual([page.texts, glint.log], [["1 copy is written"], []]);
    assert.deepEqual(glint.bytes(path), bytes);
    const copy = path.replace(".", way === "place" ? " (no place)." : " (no facts).");
    // A second time finds nothing.
    const nothing = "There is nothing to take out";
    if (way === "all") {
        await assert.rejects(glint.run("Take out facts…", copy), { message: nothing });
    } else {
        const again = await glint.run("Take out facts…", copy);
        await again.fill("way", way);
        assert.ok(again.texts.includes(nothing));
    }
    return new Uint8Array(glint.bytes(copy));
}

export const has = (bytes: Bytes, part: Bytes): boolean => latin(bytes).includes(latin(part));

/** The bytes of the coordinates, in one of the two orders. */
export const numbersOf = (isLittle: boolean): Bytes[] =>
    [HAMBURG[2], HAMBURG[4]].map((value) => ("type" in value ? value.bytes(isLittle, 0) : new Uint8Array()));

/** Those that nothing may have any more. */
export const NUMBERS = numbersOf(false);
