// Tests what the pages do with a folder that somebody moves or deletes while they look at it, or that Git can't enter.

import assert from "node:assert/strict";
import { test } from "node:test";
import { type Glint } from "glint/test";
import { cells, ON_MAIN, ROOT, start, type Repository } from "./start.ts";

const GONE = `${ROOT}\\gone`;

/** Four projects, and one that nobody has touched for longer. A few are looked at at once, and that one is the last. */
const names = ["a", "b", "c", "d", "gone"];
const files = Object.fromEntries(
    names.flatMap((name, at) => [
        [`${name}\\Cargo.toml`, { data: "", modified: Date.UTC(2026, 5, 9 - at) }],
        [`${name}\\target\\app.exe`, { data: "abc", modified: Date.UTC(2026, 5, 1) }],
    ]),
);

/** Takes away what is at `path` as soon as Git is asked about a folder. */
function removes(path: string, glint: () => Glint) {
    return (folder?: string) => {
        if (folder && glint().has(path)) glint().remove(path);
    };
}

test("a project that is moved away meanwhile is forgotten, and doesn't stop the others", async () => {
    const inGit: Record<string, Repository>[] = [{}, { gone: {} }];
    for (const repositories of inGit) {
        const glint = await start({ files, repositories, asked: removes(GONE, () => glint) });
        const page = await glint.place("Projects");
        assert.deepEqual(cells(page, "Project", "Can be freed"), [
            ["a", 3],
            ["b", 3],
            ["c", 3],
            ["d", 3],
        ]);
        assert.ok(!JSON.stringify(glint.stored.get("projects")).includes("gone"));
    }
});

test("nothing of it is offered to be freed, and nobody hears that Git can't read it", async () => {
    const glint = await start({ files, repositories: { gone: {} }, asked: removes(GONE, () => glint) });
    const page = await glint.run("Free up space…", ROOT);
    assert.deepEqual(cells(page, "Project").flat().toSorted(), ["a", "b", "c", "d"]);
    assert.ok(!page.texts.some((text) => text.includes("Git")));
});

test("a submodule that is taken out meanwhile has nothing to say, and its project does", async () => {
    const glint = await start({
        files: { "shop\\lib\\.git": "gitdir: ../.git/modules/lib\n" },
        repositories: { shop: { status: [...ON_MAIN, "? new.txt"] }, "shop\\lib": { ahead: 5 } },
        asked: removes(`${ROOT}\\shop\\lib`, () => glint),
    });
    const page = await glint.place("Projects");
    assert.deepEqual(cells(page, "Branch", "Changes", "To push"), [["main", 1, null]]);
});

test("where the drive with all of them was unplugged, nothing is forgotten", async () => {
    const git = { branch: "main", changes: 3, stashes: 0, toPull: 0, hasServer: true, toPush: 0 };
    const stored = { projects: { [ROOT]: [{ path: `${ROOT}\\a`, kinds: ["Rust"], worked: 1, git }] } };
    const glint = await start({ files, stored, asked: removes(ROOT, () => glint) });
    await assert.rejects(glint.place("Projects"));
    const { [ROOT]: kept } = Object(glint.stored.get("projects"));
    assert.deepEqual([kept.length, kept[0].git], [5, git]);
});

test("nor where it was unplugged before a folder of the person's own that has the name of a build was searched", async () => {
    const many = Array.from({ length: 5_000 }, (_, number) => [`book\\page ${number}.md`, ""]);
    const known = ["a", "logs\\b"].map((name) => ({ path: `${ROOT}\\${name}`, kinds: ["Rust"], worked: 1 }));
    const glint = await start({
        files: { "a\\Cargo.toml": "", "logs\\b\\Cargo.toml": "", ...Object.fromEntries(many) },
        stored: { projects: { [ROOT]: known } },
    });
    const page = glint.begin("Projects");
    page.stop(({ text }) => text?.includes("so far") && glint.remove(ROOT));
    await assert.rejects(page.done);
    assert.deepEqual(glint.stored.get("projects"), { [ROOT]: known });
});

test("a project in whose folder Windows starts no program is told, and doesn't stop the others", async () => {
    // It does that where the path is longer than 258 characters.
    const asked = (folder?: string) => {
        if (folder === GONE) throw new Error("The directory name is invalid");
    };
    const glint = await start({ files, repositories: { gone: {} }, asked });
    const page = await glint.place("Projects");
    assert.deepEqual(cells(page, "Project", "Branch").at(-1), ["gone", { chip: "Git can't read it", tone: "warn" }]);
    const [note] = (await glint.run("Free up space…", ROOT)).texts;
    assert.match(note, /^Git can't read these projects, so they are left out\. .*: D:\\Code\\gone$/);
});
