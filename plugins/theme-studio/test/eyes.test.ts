// Each eye sees colors as its paper says, a theme goes through one with its drawings, and what gets too alike is found.

import assert from "node:assert/strict";
import { test } from "node:test";
import { distance, lchOf, middle } from "../making/color.ts";
import { alike, EYES, seenThrough, through } from "../making/eyes.ts";
import { paletteOf, plain, type Seen, styleOf, withColors, withStyle } from "../making/theme.ts";
import { seenOf } from "./seen.ts";

test("red is what the paper has it as, and what is gray stays gray", () => {
    assert.equal(through("no-red", "#ff0000"), "#6d5f00");
    assert.equal(through("no-green", "#ff0000"), "#a39000");
    assert.equal(through("no-blue", "#ff0000"), "#ff000f");
    for (const { id } of EYES) {
        assert.equal(through(id, "#ffffff"), "#ffffff");
        assert.ok(lchOf(through(id, "#777777")).c < 0.005, id);
    }
    assert.ok(lchOf(through("no-color", "#ff7700")).c < 0.005);
});

test("in the sun dark colors are nearer to each other", () => {
    const far = (eye: string) => distance(through(eye, "#101820"), through(eye, "#302018"));
    assert.ok(far("sun") < far("") * 0.7);
});

const drawing =
    "<svg viewBox='0 0 9 9'><g id='aabbcc' fill='#ff0000'><path stroke='white' d='M1 1h3'/><use href='#aabbcc'/></g></svg>";

test("a theme goes through an eye with all its colors and drawings", () => {
    const lamp = withColors(plain("Lamp"), true, { window: "#ff0000 to #000000 at 45", sheet: "#101010" });
    const theme = withStyle(lamp, {
        corners: "round",
        stickers: [{ draw: "cat", color: "#ff0000" }],
        drawings: { a: drawing },
    });
    const before = structuredClone(theme);
    const seen = { light: seenOf(theme, false), dark: seenOf(theme, true) };
    const result = seenThrough(theme, "no-red", seen);

    assert.deepEqual(theme, before);
    assert.equal(paletteOf(result, true).window, "#6d5f00 to #000000 at 45");
    assert.equal(paletteOf(result, true).red, through("no-red", seen.dark.red));
    assert.equal(paletteOf(result, true).title, undefined);
    assert.equal(styleOf(result).corners, "round");
    assert.equal(styleOf(result).stickers[0].color, "#6d5f00");
    assert.equal(styleOf(result).drawings.a, drawing.replace("#ff0000", "#6d5f00").replace("white", "#ffffff"));
});

test("colors that one eye mixes up are found, and none for one that sees all", () => {
    const seen: Seen = { ...seenOf(plain(), false), red: "#c0392b", green: "#5d7a1f", folder: "#c0392b" };
    const pairs = alike(seen, "no-green");
    assert.ok(pairs.some(([one, other]) => one === "red" && other === "green"));
    assert.ok(!pairs.some(([one, other]) => one === "red" && other === "folder"));
    for (const [one, other] of pairs) assert.ok(distance(middle(seen[one]), middle(seen[other])) >= 0.1);
    assert.deepEqual(alike(seen, ""), []);
});
