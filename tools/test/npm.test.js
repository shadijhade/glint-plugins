// The packages of npm that plugins bring along.

import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { test } from "node:test";
import { said } from "../../sdk/check/text.js";
import { packageFaults } from "../lib/npm.js";
import { npmOf } from "./npm.js";

const CODE = "export const one = 1;\n";
const PACKAGE = { "package.json": JSON.stringify({ license: "MIT" }), LICENSE: "MIT", "esm/index.js": CODE };
const NAMED = { "lib/lib.json": '{"one": "1.2.3"}', "lib/one/LICENSE": "MIT" };

/** What is wrong with `files`, at an npm with a package that may come along and one that may not. */
async function faults(files, set = {}) {
    const npm = npmOf({ one: { "1.2.3": PACKAGE }, closed: { "1.0.0": { "package.json": "{}", "index.js": CODE } } });
    const bytes = Object.entries(files).map(([path, text]) => [path, Buffer.from(text)]);
    const found = await packageFaults(new Map(bytes), Object.assign(npm, set));
    return found.map(said);
}

test("a package is byte for byte what npm has", async () => {
    assert.deepEqual(await faults({ "main.ts": "" }), []);
    assert.deepEqual(await faults({ ...NAMED, "lib/one/esm/index.js": CODE }), []);
    assert.deepEqual(await faults({ ...NAMED, "lib/one/esm/index.js": `${CODE} ` }), [
        "lib/one/esm/index.js: It isn't as one 1.2.3 has it on npm",
    ]);
    assert.deepEqual(await faults({ ...NAMED, "lib/one/more.js": CODE }), [
        "lib/one/more.js: It isn't in one 1.2.3 on npm",
    ]);
    const [spoilt] = await faults({ ...NAMED, "lib/one/esm/index.js": CODE }, { isSpoilt: true });
    assert.match(spoilt, /its package isn't whole/);
});

test("lib.json says which packages there are", async () => {
    assert.deepEqual(await faults({ ...NAMED, "lib/one/esm/index.js": CODE, "lib/two.js": CODE }), [
        "lib/two.js: It belongs to none of the packages in lib/lib.json",
    ]);
    const first = async (files) => (await faults(files))[0];
    assert.match(await first({ "lib/one/index.js": CODE }), /^lib\/lib\.json is missing/);
    assert.match(await first({ "lib/lib.json": "[", "lib/one/index.js": CODE }), /^lib\/lib\.json is missing/);
    assert.match(await first({ "lib/lib.json": "{}" }), /names packages, and none is there/);
    assert.match(
        await first({ "lib/lib.json": '{"one": "latest"}', "lib/one/a.js": "" }),
        /is no package with a version/,
    );
    assert.match(
        await first({ "lib/lib.json": '{"none": "1.0.0"}', "lib/none/a.js": "" }),
        /can't be looked up on npm/,
    );
});

test("a package comes along with a license that lets it", async () => {
    const without = { "lib/lib.json": NAMED["lib/lib.json"], "lib/one/esm/index.js": CODE };
    assert.match((await faults(without))[0], /its license comes along/);
    const closed = await faults({ "lib/lib.json": '{"closed": "1.0.0"}', "lib/closed/index.js": CODE });
    assert.match(closed[0], /under "no license"/);
});
