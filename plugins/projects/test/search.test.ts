// Tests how projects are found in Ctrl+K.

import assert from "node:assert/strict";
import { test } from "node:test";
import { ROOT, start } from "./start.ts";

/** What a search finds among projects at these paths, of which the later ones were worked on later. */
async function found(text: string, ...paths: string[]): Promise<string[]> {
    const projects = paths.map((path, worked) => ({ path: `${ROOT}\\${path}`, kinds: [], worked }));
    const glint = await start({ files: {}, stored: { projects: { [ROOT]: projects } } });
    return (await glint.search(text)).map(({ title }) => title);
}

test("the best match comes first, and among the same ones the project that somebody worked on last", async () => {
    const paths = ["shop", "shop-api", "shopping", "my-shop", "OldShop", "workshop", "Client Shops\\api", "notes"];
    const names = ["shop", "shopping", "shop-api", "OldShop", "my-shop", "workshop", "api"];
    assert.deepEqual(await found("SHOP", ...paths), names);
});

test("a project leads to its folder, and nothing is looked for on the disk", async () => {
    const calls: string[][] = [];
    const path = `${ROOT}\\größe (2)`;
    const stored = { projects: { [ROOT]: [{ path, kinds: [], worked: 0 }] } };
    const glint = await start({ files: {}, stored, calls });
    assert.deepEqual(await glint.search(" Größe"), [{ title: "größe (2)", detail: path, open: path }]);
    assert.deepEqual(calls, []);
});

test("without a word, or before the place was opened, nothing is found", async () => {
    assert.deepEqual(await found("  ", "shop"), []);
    assert.deepEqual(await found("shop", "notes"), []);
    assert.deepEqual(await (await start({ files: { "shop\\go.mod": "" } })).search("shop"), []);
});

test("of hundreds that match, the first ones are enough", async () => {
    const paths = Array.from({ length: 300 }, (_, number) => `app ${number}`);
    const titles = await found("app", ...paths);
    assert.deepEqual([titles.length, titles[0]], [20, "app 299"]);
});
