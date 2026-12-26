// The pages on the web.

import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { CATEGORIES, RIGHTS } from "../../sdk/check/manifest.js";
import { pagesIn, pluginsIn, siteOf, withRelease } from "../lib/market.js";
import { manifestOf, pluginIn, scratch } from "./scratch.js";

const DATE = "2026-12-23T10:00:00.000Z";
const ROOT = fileURLToPath(new URL("../..", import.meta.url));

/** The site with `plugins`: for each its id, the keys in its plugin.json, its files, and what else its release has. */
function siteWith(t, plugins, counts = {}) {
    const root = scratch(t);
    const published = plugins.map(([id, set, files, { owner = 2, ...record } = {}]) => {
        pluginIn(root, id, set, files);
        const release = { manifest: manifestOf(id, set), date: DATE, size: 2_048, sha256: "", ...record };
        return [id, withRelease(undefined, release, owner)];
    });
    const files = { plugins: pluginsIn(root), published: new Map(published), pages: pagesIn(ROOT) };
    const site = siteOf({ ...files, revoked: [], counts, glint: 1 });
    return { site, pageOf: (path) => site.get(path).toString("utf8") };
}

/** All that `pattern` finds of `page`, without the tags in it. */
const allOf = (page, pattern) => Array.from(page.matchAll(pattern), ([, found]) => textOf(found));
const textOf = (html) =>
    html
        .replace(/<[^>]*>/g, "")
        .replace(/\s+/g, " ")
        .trim();
const linksIn = (page) => Array.from(page.matchAll(/ (?:href|src)="([^"]*)"/g), ([, to]) => to);

test("the page has all plugins, the most installed first and larger", (t) => {
    const both = [
        ["one", { name: "One", categories: ["order"] }, {}, { owner: 1 }],
        ["two", { name: "Two", categories: ["order", "media"] }, { "pictures/a.png": "" }],
    ];
    const { site, pageOf } = siteWith(t, both, { one: 1, two: 12_345, gone: 9 });
    const page = pageOf("index.html");
    const items = page.match(/<li class="plugin[^]*?<\/li>/g);
    assert.deepEqual(items.map(textOf), [
        "Most installed Two by Ada Counts the lines and words of text files, and saves the numbers next to them 12,345 installs",
        "One by Glint Counts the lines and words of text files, and saves the numbers next to them 1 install",
    ]);
    assert.match(
        items[0],
        /class="plugin first" data-installs="12345" data-since="[\d-]+T[^"]+" data-kinds="order media"/,
    );
    assert.match(items[1], /class="plugin" [^]*class="window bare"/);
    assert.deepEqual(allOf(page, /(<button type="button" data-kind=[^]*?<\/button>)/g), [
        "Video and audio1",
        "Tidying up2",
    ]);
    assert.ok(textOf(page).includes("2 plugins with 12,346 installs."));
    assert.equal(JSON.parse(site.get("badges/installs.json")).message, "12,346");
    assert.equal(JSON.parse(site.get("badges/plugins.json")).message, "2");
});

test("where nothing was installed yet, the newest plugin is first", (t) => {
    const { pageOf } = siteWith(t, [
        ["one", { name: "One" }],
        ["two", { name: "Two" }, {}, { date: "2026-12-24T10:00:00.000Z" }],
        ["also", { name: "Also" }],
    ]);
    const page = pageOf("index.html");
    assert.deepEqual(allOf(page, /<h2>(<a href="\w+\/"[^]*?)<\/h2>/g), ["Two", "Also", "One"]);
    assert.ok(textOf(page).includes("The newest Two"));
    assert.ok(!page.includes("installs</p>"));
});

test("a plugin has a page of its own, with what it adds and may do", (t) => {
    const types = ["jpg", "heic"];
    const set = {
        name: "Two",
        glint: "1.2",
        categories: ["media"],
        commands: [
            { label: "Cut…", call: "cut", types },
            { label: "Sort into folders…", call: "sort", types, kinds: "any" },
            { label: "Tidy up…", call: "tidy", kinds: "folders" },
            { label: "Begin here…", call: "begin", scope: "folders" },
            { label: "Send…", call: "send" },
        ],
        thumbnails: [{ call: "cover", types }],
        columns: [{ label: "Taken", call: "taken", types: [..."abcdefghijk"] }],
        search: [{ label: "Films", call: "films", keyword: "film" }],
        places: [
            { label: "All films", call: "all" },
            { label: "Colors", call: "colors", beside: true },
        ],
        words: { "pt-BR": { Taken: "Tirada" }, de: { Taken: "Aufgenommen" } },
        may: [
            { read: "chosen", why: "To read the films" },
            { reach: "films.example.com", why: "To get their titles" },
        ],
    };
    const readme = "# Two\n\nIt cuts films.\n\n## How\n\nPress [Cut](docs/cut.md).\n";
    const files = { "README.md": readme, "pictures/1 cut.png": "", "pictures/2 sort.webp": "x" };
    const { site, pageOf } = siteWith(t, [["one"], ["two", set, files, { news: "Cuts faster" }]], { two: 1 });
    const page = pageOf("two/index.html");
    assert.ok(page.includes("<title>Two, a plugin for Glint</title>"));
    assert.deepEqual(allOf(page, /<h1>([^]*?)<\/h1>/g), ["Two"]);
    assert.ok(textOf(page).includes("by Ada, version 1.0.0, December 23, 2026"));
    assert.deepEqual(allOf(page, /<div class="text">([^]*?)<\/div>/g), ["It cuts films.HowPress Cut."]);
    const file = "https://github.com/shadijhade/glint-plugins/blob/two-1.0.0/plugins/two/docs/cut.md";
    assert.ok(page.includes(`<a href="${file}">Cut</a>`));
    assert.deepEqual(allOf(page, /<div>(<dt>[^]*?<\/dd>)<\/div>/g), [
        "Cut…For JPG and HEIC files",
        "Sort into folders…For JPG and HEIC files, and for folders",
        "Tidy up…For folders",
        "Begin here…For the folder that is open",
        "Send…For files and folders",
        "JPG and HEIC filesIn the place of their icons",
        "TakenIn the list, for A, B, C, D, E, F, G, H and 3 more kinds of files",
        "All filmsIn the sidebar",
        "ColorsIn the sidebar, shown beside the files",
        "FilmsIn Ctrl+K, after “film”",
        "1.0.0Cuts fasterDecember 23, 2026",
        "SpeaksEnglish, German, Portuguese",
        "NeedsGlint 1.2 or later",
        "Download2 KB",
        "LicenseMIT",
        "Here sinceDecember 23, 2026",
    ]);
    const [rights] = allOf(page, /<ul class="rights">([^]*?)<\/section>/g);
    assert.ok(rights.startsWith("Read the files and folders you choose it forTo read the films"));
    assert.ok(rights.includes("Exchange data with films.example.comTo get their titles It can do what is listed here"));
    assert.deepEqual(allOf(page, /<h2><a href="\.\.\/(\w+)\/"/g), ["one"]);
    assert.ok(page.includes("<h2>Also by Ada</h2>"));
    assert.equal(page.match(/alt="Two, picture \d of 2"/g).length, 3);
    for (const to of linksIn(page).filter((to) => to.startsWith("../files/"))) assert.ok(site.has(to.slice(3)), to);
    assert.ok(site.has("404.html") && !site.has("plugin.html"));
});

test("a page says what a plugin with programs can do, and what one without rights can't", (t) => {
    const { pageOf } = siteWith(t, [
        ["runs", { may: [{ run: ["git", "ssh"], why: "To ask Git" }] }],
        ["shows", { may: undefined }],
    ]);
    assert.match(textOf(pageOf("runs/index.html")), /Start gitStart sshTo ask Git It can do whatever you can/);
    assert.match(textOf(pageOf("shows/index.html")), /What it may do It can only show you something\./);
});

test("each category and each right that a plugin can have is said in words", (t) => {
    const why = "To try it";
    const may = Object.entries(RIGHTS).flatMap(([key, { words, isName }]) =>
        [...words, ...(isName ? ["%APPDATA%/a.json"] : [])].map((word) => ({ [key]: word, why })),
    );
    const plugins = CATEGORIES.map((category) => [category, { glint: "1.0", categories: [category], may }]);
    const { pageOf } = siteWith(t, plugins);
    assert.equal(pageOf("index.html").match(/<button type="button" data-kind=/g).length, CATEGORIES.length);
    for (const category of CATEGORIES) {
        const page = pageOf(`${category}/index.html`);
        assert.doesNotMatch(page, /undefined/);
        const [rights] = page.match(/<ul class="rights">[^]*?<\/ul>/);
        // Without words of its own, a right would stand there as plugin.json has it: "reach:added".
        assert.ok(!/>\s*\w+:|>\s*(plan|looks)\s*</.test(rights), rights);
    }
});

test("a stranger's words are nothing but words", (t) => {
    const script = '<script src="x"> & "more"';
    const set = {
        name: "Two & Co",
        description: script,
        author: "O'Neil <b>",
        license: script,
        commands: [{ label: script, call: "count" }],
        may: [{ read: script, why: script }],
    };
    const readme = `${script}\n\n[a](javascript:alert(1)) [b](//example.com) <img src=x>\n\n\`\`\`\n${script}\n\`\`\`\n`;
    const { pageOf } = siteWith(t, [["two", set, { "README.md": readme }, { news: script }]]);
    for (const path of ["index.html", "two/index.html"]) {
        const page = pageOf(path);
        assert.ok(page.includes("&#60;script src=&#34;x&#34;&#62; &#38; &#34;more&#34;"));
        assert.equal(page.match(/<script/g).length, 1);
        assert.ok(!/javascript:|<img src=x|"\/\/example/.test(page));
        assert.ok(page.includes("Two &#38; Co") && page.includes("O&#39;Neil &#60;b&#62;"));
    }
});
