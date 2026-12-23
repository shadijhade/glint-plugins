// The Glint on this PC. Its folder is a made-up one here.

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { take, tryOut } from "../lib/glint.js";
import { pluginIn, scratch, withFiles } from "./scratch.js";

/** A repository, and a Glint that has the plugin "word-count" as its maker left it. */
function made(t) {
    const [root, glint] = [scratch(t), scratch(t)];
    const plugins = join(glint, "plugins");
    const folder = pluginIn(glint, "word-count", { $schema: "./.glint/plugin.schema.json" });
    withFiles(folder, { ".glint/glint.d.ts": "", "tsconfig.json": "{}", "AGENTS.md": "" });
    return { root, plugins, folder: join(root, "plugins", "word-count") };
}

test("a plugin is taken over from Glint, without what is for its maker", (t) => {
    const { root, plugins, folder } = made(t);
    withFiles(folder, { "old.ts": "" });
    take(root, "word-count", plugins);
    assert.equal(JSON.parse(readFileSync(join(folder, "plugin.json"), "utf8")).$schema, "../../sdk/plugin.schema.json");
    assert.deepEqual(
        ["main.ts", "old.ts", ".glint", "tsconfig.json", "AGENTS.md"].filter((name) => existsSync(join(folder, name))),
        ["main.ts"],
    );
    assert.throws(() => take(root, "letters", plugins), /Glint has no plugin called letters/);
});

test("Glint runs a plugin from the repository, and no longer when it is asked again", (t) => {
    const { root, plugins } = made(t);
    pluginIn(root, "letters");
    assert.equal(tryOut(root, "letters", plugins), true);
    assert.ok(existsSync(join(plugins, "letters", "main.ts")));
    assert.throws(() => take(root, "letters", plugins), /Glint has letters from here already/);
    assert.equal(tryOut(root, "letters", plugins), false);
    assert.ok(!existsSync(join(plugins, "letters")));
    assert.ok(existsSync(join(root, "plugins", "letters", "main.ts")), "only the link is gone");

    take(root, "word-count", plugins);
    assert.throws(() => tryOut(root, "word-count", plugins), /Glint has another plugin called word-count already/);
    assert.throws(() => tryOut(root, "nothing", plugins), /plugins\/nothing isn't there/);
});
