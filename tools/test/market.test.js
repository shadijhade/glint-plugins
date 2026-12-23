// What comes out of the plugins that were merged: their releases, and the list that Glint reads.

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { ROBOT, addressOf } from "../lib/github.js";
import { countsIn, countsOf, pluginsIn, publishedIn, siteOf, withRelease } from "../lib/market.js";
import { makeReleases, ownerOn, waitingIn } from "../lib/publish.js";
import { serve } from "../lib/serve.js";
import { unzip } from "../lib/zip.js";
import { Played } from "./github.js";
import { commit, git, manifestOf, pluginIn, scratch, withFiles } from "./scratch.js";

const DATE = "2026-12-23T10:00:00.000Z";
const REPOSITORY = "https://github.com/shadijhade/glint-plugins";

test("what was merged comes out once, and goes into the list that Glint reads", async (t) => {
    const [root, data] = [scratch(t), scratch(t)];
    const out = join(scratch(t), "out");
    withFiles(root, { "revoked.json": [{ id: "bad", versions: ["1.0.0"], why: "It wasn't what it said" }] });
    pluginIn(root, "one", { name: "One" });
    pluginIn(root, "two", { name: "Two" }, { "test/main.test.ts": "", "pictures/a.png": "" });
    const owners = { one: 1, two: 2 };
    const bringOut = (date) => makeReleases({ root, data, out, date, ownerOf: async (id) => owners[id] });

    assert.deepEqual(waitingIn(root, data), ["one", "two"]);
    assert.deepEqual(await bringOut(DATE), ["one-1.0.0", "two-1.0.0"]);
    const folder = join(out, "releases", "two-1.0.0");
    assert.deepEqual(readdirSync(folder).sort(), ["notes.md", "title.txt", "two-1.0.0.zip", "update.zip"]);
    const zip = readFileSync(join(folder, "two-1.0.0.zip"));
    assert.deepEqual(zip, readFileSync(join(folder, "update.zip")));
    assert.deepEqual([...unzip(zip).keys()], ["README.md", "icon.svg", "main.ts", "plugin.json"]);
    assert.match(readFileSync(join(folder, "notes.md"), "utf8"), /- Read the files and folders that it is used on/);

    // The workflow puts it into the branch `data`.
    const write = (id) =>
        withFiles(data, { [`published/${id}.json`]: readFileSync(join(out, "published", `${id}.json`)) });
    ["one", "two"].forEach(write);
    assert.deepEqual(waitingIn(root, data), []);
    assert.deepEqual(await bringOut(DATE), []);

    withFiles(join(root, "plugins", "one"), {
        "plugin.json": manifestOf("one", { version: "1.1.0", glint: "1.0" }),
        "CHANGELOG.md": "## 1.1.0\n\n- Counts faster\n",
    });
    assert.deepEqual(waitingIn(root, data), ["one"]);
    assert.deepEqual(await bringOut("2026-12-24T10:00:00.000Z"), ["one-1.1.0"]);
    write("one");

    const site = siteOf({
        plugins: pluginsIn(root),
        published: publishedIn(data),
        revoked: JSON.parse(readFileSync(join(root, "revoked.json"), "utf8")),
        counts: { one: 7 },
        glint: 1,
    });
    const { format, plugins, revoked } = JSON.parse(site.get("index.json"));
    assert.equal(format, 1);
    assert.deepEqual(revoked, [{ id: "bad", versions: ["1.0.0"], why: "It wasn't what it said" }]);
    assert.deepEqual(JSON.parse(site.get("counts.json")), { one: 7 });
    const [one, two] = plugins;
    assert.deepEqual([one.id, one.by, one.since, two.id, two.by], ["one", "glint", DATE, "two", undefined]);
    assert.equal(one.source, `${REPOSITORY}/tree/one-1.1.0/plugins/one`);
    // The older one is for a Glint that is too old for the later one.
    assert.deepEqual(
        one.releases.map(({ manifest, news }) => [manifest.version, news]),
        [
            ["1.1.0", "Counts faster"],
            ["1.0.0", undefined],
        ],
    );
    const [{ file, update }] = one.releases;
    assert.equal(file.at, `${REPOSITORY}/releases/download/one-1.1.0/one-1.1.0.zip`);
    assert.equal(update, `${REPOSITORY}/releases/download/one-1.1.0/update.zip`);
    for (const { at, size, sha256 } of [one.icon, one.page, ...two.pictures]) {
        assert.equal(site.get(at).length, size);
        assert.equal(createHash("sha256").update(site.get(at)).digest("hex"), sha256);
    }
});

test("nothing comes out of a plugin.json that can't be read", async (t) => {
    const root = scratch(t);
    pluginIn(root, "one", { license: "Mine" });
    const bringOut = () => makeReleases({ root, out: join(root, "out"), date: DATE, ownerOf: async () => 1 });
    await assert.rejects(bringOut, /^Error: plugins\/one\/plugin\.json, line 1: `license` is one of/);
});

test("a version below the one that is out is a mistake", async (t) => {
    const [root, data] = [scratch(t), scratch(t)];
    pluginIn(root, "one");
    const later = { manifest: manifestOf("one", { version: "2.0.0" }), date: DATE, size: 1, sha256: "" };
    withFiles(data, { "published/one.json": withRelease(undefined, later, 1) });
    const bringOut = () => makeReleases({ root, data, out: join(data, "out"), date: DATE, ownerOf: async () => 1 });
    await assert.rejects(bringOut, /one 2\.0\.0 is out, which is later than 1\.0\.0/);
});

test("a new plugin belongs to whoever sent it in, with a form or a pull request", async (t) => {
    const root = scratch(t);
    git(root, "init", "--quiet");
    const played = new Played();
    const { asked } = played;
    const merged = new Map();
    const get = async (path) =>
        path.startsWith("/commits/") ? (merged.get(path.split("/")[2]) ?? []) : asked.ask(path);
    const github = { ask: get, senderOf: (pull) => asked.senderOf(pull) };
    const ownerOf = ownerOn(github, 1, root);
    /** Merges `id`, which has come with `pull`. */
    const merge = (id, pull) => {
        pluginIn(root, id);
        commit(root);
        merged.set(git(root, "rev-parse", "HEAD").trim(), pull ? [pull] : []);
    };
    merge("by-hand", undefined);
    merge("by-pull", { number: 90, user: { id: 7, type: "User" } });
    const made = played.opens({ title: "", body: "", head: "submission/by-form", base: "master" });
    played.commits.set("submission/by-form", [{ commit: { author: { email: addressOf({ id: 8, login: "eve" }) } } }]);
    merge("by-form", made);
    assert.deepEqual([await ownerOf("by-hand"), await ownerOf("by-pull"), await ownerOf("by-form")], [1, 7, 8]);

    // A commit in a name that says no number belongs to nobody, and nothing comes out in that case.
    played.commits.set("submission/by-form", [{ commit: { author: { email: "eve@example.com" } } }]);
    await assert.rejects(ownerOf("by-form"), /Nobody knows who has sent by-form/);
    assert.equal(made.user.id, ROBOT.id);
});

test("installs are counted, and updates aren't", (t) => {
    const release = (tag, downloads, updates) => ({
        tag_name: tag,
        assets: [
            { name: `${tag}.zip`, download_count: downloads },
            { name: "update.zip", download_count: updates },
        ],
    });
    const releases = [
        ["two-1.0.0", 5, 9],
        ["one-1.0.0", 3, 0],
        ["one-1.1.0", 4, 90],
        ["tools", 1, 1],
    ];
    assert.deepEqual(countsOf(releases.map((one) => release(...one))), { one: 7, two: 5 });
    const data = scratch(t);
    assert.deepEqual([countsIn(undefined), countsIn(data)], [{}, {}]);
    assert.deepEqual(countsIn(withFiles(data, { "counts.json": { one: 7 } })), { one: 7 });
});

test("the marketplace of this folder is served with the plugins as they are now", async (t) => {
    const root = scratch(t);
    const pages = { "site/index.html": "<ol>{{plugins}}</ol>", "site/plugin.html": "<h1>{{name}} {{by}}</h1>" };
    withFiles(root, { "revoked.json": [], ...pages });
    pluginIn(root, "one", { author: "Glint" });
    const server = await serve(root, 0, () => {});
    t.after(() => server.close());
    const at = `http://127.0.0.1:${server.address().port}`;
    const { plugins } = await (await fetch(`${at}/index.json`)).json();
    assert.equal(plugins[0].by, "glint");
    const { at: package_, size, sha256 } = plugins[0].releases[0].file;
    const bytes = new Uint8Array(await (await fetch(`${at}/${package_}`)).arrayBuffer());
    assert.equal(bytes.length, size);
    assert.equal(createHash("sha256").update(bytes).digest("hex"), sha256);
    const missing = await fetch(`${at}/files/../../deno.json`);
    await missing.body?.cancel();
    assert.equal(missing.status, 404);
    const counts = await fetch(`${at}/counts.json`);
    assert.deepEqual(await counts.json(), {});
    const again = await fetch(`${at}/counts.json`, { headers: { "if-none-match": counts.headers.get("etag") } });
    assert.equal(again.status, 304);
    const page = await fetch(at);
    assert.equal(page.headers.get("content-type"), "text/html; charset=utf-8");
    assert.match(await page.text(), /^<ol>\s*<li class="plugin first"/);
    const own = await fetch(`${at}/one/`);
    assert.equal(own.headers.get("content-type"), "text/html; charset=utf-8");
    assert.match(await own.text(), /^<h1>one by Glint, version 1\.0\.0, /);

    writeFileSync(join(root, "plugins", "one", "plugin.json"), JSON.stringify(manifestOf("one", { version: "1.0.1" })));
    const { plugins: later } = await (await fetch(`${at}/index.json`)).json();
    assert.equal(later[0].releases[0].manifest.version, "1.0.1");
});
