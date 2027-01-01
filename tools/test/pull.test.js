// Pull requests with a plugin.

import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { ROBOT, addressOf } from "../lib/github.js";
import { withRelease } from "../lib/market.js";
import { readPull } from "../lib/pull.js";
import { distance } from "../lib/sending.js";
import { commit, git, manifestOf, pluginIn, scratch, withFiles } from "./scratch.js";

const DATE = "2026-12-23T10:00:00.000Z";
const [KEEPER, ADA, BOB] = [1, 2, 3];

/** A repository with the plugin "word-count", which is out, and a pull request that does `change` and commits it. */
function pulled(t, change, commitIt = commit) {
    const [root, data] = [scratch(t), scratch(t)];
    git(root, "init", "--quiet", "--initial-branch=master");
    withFiles(root, { "README.md": "All of them" });
    pluginIn(root, "word-count", { name: "Word Count" });
    commit(root);
    git(root, "checkout", "--quiet", "-b", "change");
    change(root, join(root, "plugins", "word-count"));
    commitIt(root);
    git(root, "checkout", "--quiet", "master");
    git(root, "merge", "--quiet", "--no-ff", "--message=Merged", "change");
    const out = { manifest: manifestOf("word-count"), date: DATE, size: 1, sha256: "" };
    withFiles(data, { "published/word-count.json": withRelease(undefined, out, ADA) });
    return { root, data, author: ADA, keeper: KEEPER };
}

const later = (set) => ({ "plugin.json": manifestOf("word-count", { version: "1.1.0", ...set }) });
const sent = (pull, id = "word-count") =>
    readPull(pull)
        .sent.get(id)
        .faults.map(({ text }) => text);

test("a pull request brings a new version of a plugin of whoever sends it", (t) => {
    const may = [{ write: "chosen", why: "To put them in order" }];
    const pull = pulled(t, (_, plugin) => withFiles(plugin, later({ may })));
    const { ids, faults, sent: found } = readPull(pull);
    assert.deepEqual([ids, faults, sent(pull)], [["word-count"], [], []]);
    assert.deepEqual([...found.get("word-count").fresh], ["write:chosen"]);
    assert.match(sent({ ...pull, author: BOB })[0], /^There is a plugin called word-count by somebody else/);
    assert.deepEqual(sent({ ...pull, author: KEEPER }), []);
    assert.deepEqual(readPull(pulled(t, () => {})).faults, ["It changes nothing"]);
});

test("a pull request that was made of a form is by whoever filled that in", (t) => {
    const by = (id) => (root) => commit(root, `--author=eve <${addressOf({ id, login: "eve" })}>`);
    const of = (id) => ({ ...pulled(t, (_, plugin) => withFiles(plugin, later()), by(id)), author: ROBOT.id });
    assert.deepEqual(sent(of(ADA)), []);
    assert.match(sent(of(BOB))[0], /by somebody else/);
    // Who writes that number into a commit of their own is still themselves.
    assert.match(sent({ ...of(ADA), author: BOB })[0], /by somebody else/);
});

test("a pull request changes nothing but its plugin", (t) => {
    const pull = pulled(t, (root, plugin) => {
        withFiles(plugin, later());
        withFiles(root, { "tools/plugins.js": "", "sdk/glint.js": "" });
    });
    assert.match(readPull(pull).faults[0], /^It changes sdk\/glint\.js, tools\/plugins\.js\. A pull request/);
    assert.deepEqual(readPull({ ...pull, author: KEEPER }).faults, []);

    const two = pulled(t, (root, plugin) => {
        withFiles(plugin, later());
        pluginIn(root, "letters");
    });
    assert.match(readPull(two).faults[0], /^It changes letters and word-count\. Send each plugin by itself/);
});

test("a pull request brings files and no links", (t) => {
    // Windows makes no links for just anybody, but a commit can have one.
    const withLink = (root) => {
        const id = git(root, "hash-object", "-w", "README.md").trim();
        git(root, "add", "--all");
        git(root, "update-index", "--add", "--cacheinfo", `120000,${id},plugins/word-count/link.ts`);
        git(root, "commit", "--quiet", "--message", "A link");
        git(root, "checkout", "--quiet", "--force", "HEAD");
    };
    const { faults } = readPull(pulled(t, (_, plugin) => withFiles(plugin, later()), withLink));
    assert.deepEqual(faults, ["plugins/word-count/link.ts is no plain file, but a link or a program"]);
});

test("a version that is out can't be sent again", (t) => {
    const pull = pulled(t, (_, plugin) => withFiles(plugin, { "main.ts": "// changed" }));
    const text = "1.0.0 is out already. Give this one a higher `version` than that";
    assert.deepEqual(sent(pull), [text]);
    assert.deepEqual(sent({ ...pull, author: KEEPER }), [text]);
});

test("nobody but the owner sends in a program", (t) => {
    const native = { exe: "word-count.exe", sig: "RWQ=" };
    const pull = pulled(t, (_, plugin) => withFiles(plugin, later({ native })));
    assert.match(sent(pull)[0], /^Only Glint's own plugins have a program for their code/);
    assert.deepEqual(sent({ ...pull, author: KEEPER }), []);
});

test("a plugin that would be taken for another is refused", (t) => {
    const near = { ...pulled(t, (root) => pluginIn(root, "word-counts")), author: BOB };
    assert.match(sent(near, "word-counts")[0], /^It would be taken for the plugin "word-count"/);
    const set = { name: "word count", author: "Glint" };
    const same = { ...pulled(t, (root) => pluginIn(root, "letters", set)), author: BOB };
    assert.deepEqual(sent(same, "letters"), [
        'It would be taken for the plugin "word-count". Give it another name',
        'Its author can\'t be called "Glint"',
    ]);
    assert.deepEqual(sent({ ...same, author: KEEPER }, "letters"), []);
    const distances = [
        ["abc", "abd"],
        ["abc", "abcd"],
        ["", "ab"],
        ["git", "gti"],
    ].map(([a, b]) => distance(a, b));
    assert.deepEqual(distances, [1, 1, 2, 2]);
});

test("a plugin can be taken out", (t) => {
    const { ids, removed, faults } = readPull(pulled(t, (_, plugin) => rmSync(plugin, { recursive: true })));
    assert.deepEqual([ids, removed, faults], [[], ["word-count"], []]);
});
