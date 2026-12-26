// The recipes in RECIPES.md, as the plugins that they are: each comes through the check, and does what it says. What
// they have to do is in `recipes/`, in a file for each, which becomes the plugin's own test. The plugin in GUIDE.md is
// one too.

import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { check } from "../../sdk/check/check.js";
import { said } from "../../sdk/check/text.js";
import { ICON, PICTURE, manifestOf, scratch, withFiles } from "./scratch.js";

const TESTS = fileURLToPath(new URL("recipes/", import.meta.url));
const README =
    "Shows how something is done that many plugins do. It is one of the recipes for those who make plugins.\n";

const page = (name) => readFileSync(new URL(`../../${name}`, import.meta.url), "utf8").replaceAll("\r\n", "\n");
/** The first box in `text` with something in this `language`. */
const boxIn = (text, language) => new RegExp(`^\`\`\`${language}\\n([^]*?)^\`\`\`$`, "m").exec(text)?.[1];

const text = page("RECIPES.md");
const recipes = text
    .split(/^## /m)
    .slice(1)
    .map((part) => {
        const title = part.split("\n", 1)[0];
        const id = title
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/-$/, "");
        return { title, id, part };
    });

/**
 * Looks at the plugin in the boxes of `part`, which says the rest about itself in `about`. Gives how many tests passed.
 */
async function passes(t, id, part, about = {}) {
    const folder = withFiles(join(scratch(t), id), {
        "plugin.json": { ...about, ...JSON.parse(boxIn(part, "json")) },
        "main.ts": boxIn(part, "ts"),
        "icon.svg": ICON,
        "README.md": README,
        "pictures/1.png": PICTURE,
        "test/main.test.ts": readFileSync(join(TESTS, `${id}.ts`), "utf8"),
    });
    const { steps } = await check(folder);
    assert.deepEqual(
        steps.flatMap(({ faults }) => faults.map(said)),
        [],
    );
    return steps.at(-1).passed;
}

for (const { title, id, part } of recipes) {
    test(`the recipe "${title}" is a plugin that works`, async (t) => {
        const { commands, may, ...about } = manifestOf(id, { name: title });
        assert.ok((await passes(t, id, part, about)) > 0);
    });
}

test("so is the whole plugin at the top of the guide", async (t) => {
    assert.ok((await passes(t, "word-count", page("GUIDE.md"))) > 0);
});

test("the list at the top has all recipes, and leads to them", () => {
    const anchorOf = (title) =>
        title
            .toLowerCase()
            .replace(/[^a-z0-9 -]/g, "")
            .replaceAll(" ", "-");
    const links = Array.from(text.matchAll(/\]\(#([^)]+)\)/g), ([, anchor]) => anchor);
    assert.deepEqual(links.sort(), recipes.map(({ title }) => anchorOf(title)).sort());
    const tests = readdirSync(TESTS).sort();
    assert.deepEqual(tests, [...recipes.map(({ id }) => id), "word-count"].map((id) => `${id}.ts`).sort());
});
