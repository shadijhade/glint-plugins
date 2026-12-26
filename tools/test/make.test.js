// Making a plugin without Glint, the large example in ADVANCED.md, and what agents read on the web.

import assert from "node:assert/strict";
import { cpSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { check } from "../../sdk/check/check.js";
import { said } from "../../sdk/check/text.js";
import { textsFor } from "../lib/llms.js";
import { BEGINS, make } from "../lib/make.js";
import { ICON, PICTURE, scratch, withFiles } from "./scratch.js";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));

/** Looks at the plugin in `folder`, in which nothing is wrong once it has a picture. Gives the steps. */
async function looksFine(folder) {
    const { steps } = await check(withFiles(folder, { "pictures/1.png": PICTURE }));
    assert.deepEqual(
        steps.flatMap(({ faults }) => faults.map(said)),
        [],
    );
    return steps;
}

/** A repository with nothing in it but what plugins begin with. */
function repository(t) {
    const root = scratch(t);
    cpSync(join(ROOT, "sdk", "begin"), join(root, "sdk", "begin"), { recursive: true });
    return root;
}

for (const begins of BEGINS) {
    test(`a plugin that begins with "${begins}" works as it is made`, async (t) => {
        const root = repository(t);
        make(root, "log-desk", { begins, author: 'Ada "$&"' });
        const folder = join(root, "plugins", "log-desk");
        await looksFine(folder);
        const { name, author, $schema } = JSON.parse(readFileSync(join(folder, "plugin.json"), "utf8"));
        assert.deepEqual([name, author, $schema], ["Log Desk", 'Ada "$&"', "../../sdk/plugin.schema.json"]);
        assert.match(readFileSync(join(folder, "README.md"), "utf8"), /^# Log Desk\n/);
    });
}

test("one that can't be made says why, and takes the place of none", (t) => {
    const root = repository(t);
    make(root, "log-desk", { author: "Ada" });
    assert.throws(() => make(root, "log-desk", { author: "Ada" }), /plugins\/log-desk is there already/);
    assert.throws(() => make(root, "Log_Desk", { author: "Ada" }), /can't be its folder's name/);
    assert.throws(
        () => make(root, "other", { author: "Ada", begins: "window" }),
        /begins with one of command, preview/,
    );
    assert.throws(() => make(root, "other"), /Say who makes it/);
});

test("the large example in ADVANCED.md is a plugin that works", async (t) => {
    const page = readFileSync(join(ROOT, "ADVANCED.md"), "utf8").replaceAll("\r\n", "\n");
    const boxes = Array.from(page.matchAll(/^\*\*`([^`]+)`\*\*\n\n```\w+\n([^]*?)^```$/gm), ([, path, text]) => [
        path,
        text,
    ]);
    assert.ok(boxes.length > 5);
    const readme =
        "# Subtitle Times\n\nMoves the times of subtitles, all of them or only those that you tick, and saves them.\n";
    const files = { ...Object.fromEntries(boxes), "README.md": readme, "icon.svg": ICON };
    const steps = await looksFine(withFiles(join(scratch(t), "subtitle-times"), files));
    assert.equal(steps.at(-1).name, "tests");
    assert.equal(steps.at(-1).passed, 5);
});

test("agents find all pages on the web, also in one file", () => {
    const texts = textsFor(ROOT);
    const [index, all] = ["llms.txt", "llms-full.txt"].map((path) => texts.get(path).toString("utf8"));
    const listed = Array.from(index.matchAll(/\/master\/([^)]+)\)/g), ([, path]) => path);
    const whole = Array.from(all.matchAll(/^<file path="([^"]+)">$/gm), ([, path]) => path);
    // The names of signs are there to be searched.
    assert.deepEqual(listed, [...whole, "sdk/signs.d.ts"]);
    assert.ok(listed.includes("ADVANCED.md") && listed.includes("sdk/glint.d.ts"));
    assert.ok(all.includes("export function startGlint("));
});
