// Tests the page of a folder. It works in one way, whatever kind of server the folder is on.

import assert from "node:assert/strict";
import { test } from "node:test";
import { madeDav } from "./made-dav.ts";
import { madeS3, refusal } from "./made-s3.ts";
import { names, open, openPlace, startWith, textsOf, tick, until } from "./made.ts";

const FILES = {
    "docs/a & b.txt": "a text",
    "docs/100% #1 + ü.md": "# Odd",
    "docs/猫🐈/deep.txt": "far down",
    "file 10.txt": "ten",
    "file 9.txt": "nine",
};

/** What holds for a folder on a server, whatever kind of server that is. */
for (const [kind, made] of Object.entries({ WebDAV: madeDav, S3: madeS3 })) {
    test(`A server with ${kind} opens as a table, folders first and numbers as people count`, async () => {
        const page = await openPlace(await startWith(made(FILES)));
        assert.deepEqual(names(page), ["docs", "file 9.txt", "file 10.txt"]);
        const [, [, size, changed]] = page.rows;
        assert.equal(size, 4);
        assert.deepEqual(changed, { date: Date.parse("2026-12-23T08:15:00Z") });
    });

    test(`${kind}: a double click opens a folder, and a button for each folder on the way leads back`, async () => {
        const { server, ...others } = made(FILES);
        const page = await openPlace(await startWith({ server, ...others }));
        await open(page, "docs");
        assert.deepEqual(names(page), ["猫🐈", "100% #1 + ü.md", "a & b.txt"]);
        await open(page, "猫🐈");
        assert.deepEqual(names(page), ["deep.txt"]);
        assert.deepEqual(page.buttons.slice(0, 3), [server.name, "docs", "猫🐈"]);
        const { buttons } = page.blocks.find(({ buttons }) => buttons);
        assert.deepEqual(
            buttons.map(({ icon, keys }: { icon?: string; keys?: string }) => [icon, keys]),
            [
                [undefined, undefined],
                [undefined, "Alt+Up"],
                ["refresh-cw", "F5"],
            ],
        );
        await page.press("docs");
        assert.equal(names(page).length, 3);
        await page.press(server.name);
        assert.equal(names(page).length, 3);
        assert.ok(names(page).includes("docs"));
    });

    test(`${kind}: a new folder is there at once, and only a free name is taken for it`, async () => {
        const server = made(FILES);
        const page = await openPlace(await startWith(server));
        await page.press("New folder…");
        assert.equal(page.title, `New folder in “${server.server.name}”`);
        await assert.rejects(page.press("Make it"), /Fill in a name/);
        for (const [name, reason] of Object.entries({
            docs: /There is something with this name already/,
            "a/b": /A name can't have a “\/” in it/,
            "..": /A name can't be only dots/,
        })) {
            await page.fill("Name", name);
            await assert.rejects(page.press("Make it"), reason);
        }
        await page.fill("Name", " 100% new #1 ");
        await page.press("Make it");
        assert.deepEqual(names(page), ["100% new #1", "docs", "file 9.txt", "file 10.txt"]);
        assert.ok(server.files.has("100% new #1/"));
        await open(page, "100% new #1");
        assert.ok(page.texts.includes("There is nothing in it."));
    });

    test(`${kind}: a file gets another name, and a folder with all that is in it`, async () => {
        const server = made(FILES);
        const page = await openPlace(await startWith(server));
        await tick(page, "file 9.txt");
        await page.press("Rename…");
        assert.equal(page.fields.Name, "file 9.txt");
        await page.fill("Name", "file 10.txt");
        await assert.rejects(page.press("Rename"), /There is something with this name already/);
        await page.fill("Name", "File 9.txt");
        await page.press("Rename");
        await tick(page, "docs");
        await page.press("Rename…");
        await page.fill("Name", "old & gone");
        await page.press("Rename");
        assert.deepEqual(names(page), ["old & gone", "File 9.txt", "file 10.txt"]);
        assert.deepEqual(textsOf(server.files), {
            "File 9.txt": "nine",
            "file 10.txt": "ten",
            "old & gone/100% #1 + ü.md": "# Odd",
            "old & gone/a & b.txt": "a text",
            "old & gone/猫🐈/deep.txt": "far down",
        });
    });

    test(`${kind}: nobody is asked for anything when the name stays as it is`, async () => {
        for (const [name, typed] of Object.entries({ "file 9.txt": "file 9.txt", docs: " docs ", " a ": " a " })) {
            const server = made({ ...FILES, " a ": "a" });
            const page = await openPlace(await startWith(server));
            await tick(page, name);
            await page.press("Rename…");
            await page.fill("Name", typed);
            server.asked.length = 0;
            await page.press("Rename");
            assert.equal(page.title, server.server.name);
            assert.deepEqual(server.asked, []);
        }
    });

    test(`${kind}: a name that somebody else has taken in the meantime isn't written over`, async () => {
        const server = made(FILES);
        const page = await openPlace(await startWith(server));
        await tick(page, "file 9.txt");
        await page.press("Rename…");
        await page.fill("Name", "new.txt");
        server.files.set("new.txt", new Uint8Array(3));
        await assert.rejects(page.press("Rename"), /There is something with this name already/);
        assert.equal(server.files.get("new.txt")?.length, 3);
        assert.ok(server.files.has("file 9.txt"));
    });

    test(`${kind}: before anything is deleted, a page says how much that is`, async () => {
        const server = made(FILES);
        const page = await openPlace(await startWith(server));
        await tick(page, "docs", "file 9.txt");
        await page.press("Delete…");
        assert.equal(page.title, `Delete from “${server.server.name}”?`);
        assert.deepEqual(page.facts, { Files: 4, Folders: 2, Size: { size: 23 } });
        assert.deepEqual(names(page), ["docs", "file 9.txt"]);
        await page.press("Cancel");
        assert.equal(server.files.size, 5);
        await page.press("Delete…");
        await page.press("Delete for good");
        assert.deepEqual(names(page), ["file 10.txt"]);
        assert.deepEqual([...server.files.keys()], ["file 10.txt"]);
        assert.ok(page.progress.some(({ done = 0, of }) => done === of));
    });

    test(`${kind}: what can't be deleted is named, and the page shows what is left`, async () => {
        const server = made(FILES);
        const instead = ({ method, url }: Request) =>
            method === "DELETE" && url.endsWith("9.txt") ? new Response(null, { status: 403 }) : undefined;
        const page = await openPlace(await startWith(server, {}, instead));
        await tick(page, "file 9.txt", "docs");
        await page.press("Delete…");
        await assert.rejects(page.press("Delete for good"), /“file 9.txt”: The server doesn't allow you to do that/);
        assert.equal(page.title, server.server.name);
        assert.ok(names(page).includes("file 9.txt"));
    });

    test(`${kind}: what is gone when the person stops a deletion isn't in sight any more`, async () => {
        const server = made(FILES);
        const { promise: never } = Promise.withResolvers<undefined>();
        const instead = ({ method, url }: Request) =>
            method === "DELETE" && url.endsWith("10.txt") ? never : undefined;
        const page = await openPlace(await startWith(server, {}, instead));
        await tick(page, "file 9.txt", "file 10.txt");
        await page.press("Delete…");
        const deletes = page.press("Delete for good");
        await until(() => !server.files.has("file 9.txt"));
        page.stop();
        await deletes;
        assert.equal(page.title, server.server.name);
        assert.deepEqual(names(page), ["docs", "file 10.txt"]);
    });

    test(`${kind}: only what is in sight can be meant by a button`, async () => {
        const server = made(FILES);
        const page = await openPlace(await startWith(server));
        await tick(page, "docs", "file 9.txt", "file 10.txt");
        await page.fill("Find", "TXT 1");
        assert.deepEqual(names(page), ["file 10.txt"]);
        assert.ok(page.texts.includes("Shown: 1 of 3"));
        await page.press("Delete…");
        assert.deepEqual(names(page), ["file 10.txt"]);
        await page.press("Delete for good");
        assert.deepEqual(names(page), ["docs", "file 9.txt"]);
    });
}

test("A folder is looked at anew after a change, though the person stops just that", async () => {
    const { promise: never } = Promise.withResolvers<undefined>();
    let lists = 0;
    const instead = ({ method }: Request) => (method === "PROPFIND" && (lists += 1) === 2 ? never : undefined);
    const page = await openPlace(await startWith(madeDav(FILES, "nothing"), {}, instead));
    await tick(page, "file 9.txt");
    await page.press("Delete…");
    const deletes = page.press("Delete for good");
    await until(() => lists === 2);
    page.stop();
    await deletes;
    assert.deepEqual(names(page), ["docs", "file 10.txt"]);
});

test("A button means what was ticked right before it was pressed", async () => {
    const page = await openPlace(await startWith(madeDav(FILES)));
    await tick(page, "file 9.txt");
    const ticking = tick(page, "docs");
    // Glint does that when a button is pressed meanwhile.
    page.stop();
    await page.press("Delete…");
    await ticking;
    assert.deepEqual(names(page), ["docs", "file 9.txt"]);
    await page.press("Cancel");
    await tick(page, "file 9.txt");
    const unticking = page.untick(0);
    page.stop();
    await page.press("Delete…");
    await unticking;
    assert.deepEqual(names(page), ["file 9.txt"]);
    await page.press("Cancel");
    const others = [page.untick(1), tick(page, "file 10.txt")];
    page.stop();
    await page.press("Rename…");
    await Promise.all(others);
    assert.equal(page.title, "Rename “file 10.txt”");
});

test("A right click means that file alone, or all that are ticked when it is one of them", async () => {
    const { server, ...others } = madeS3(FILES);
    const page = await openPlace(await startWith({ server, ...others }));
    const number = (name: string) => names(page).indexOf(name);
    const ofAll = ["Open", "Download…", "Rename…"];
    assert.deepEqual(page.menu(number("docs")), [...ofAll, "Delete…"]);
    assert.deepEqual(page.menu(number("file 9.txt")), [...ofAll, "Copy a link…", "Delete…"]);
    await tick(page, "docs", "file 10.txt");
    for (const [name, meant] of Object.entries({ "file 9.txt": ["file 9.txt"], docs: ["docs", "file 10.txt"] })) {
        await page.choose("Delete…", number(name));
        assert.deepEqual(names(page), meant);
        await page.press("Cancel");
    }
    for (const [label, title] of [
        ["Rename…", "Rename “file 10.txt”"],
        ["Copy a link…", "A link to “file 10.txt”"],
    ]) {
        await page.choose(label, number("file 10.txt"));
        assert.equal(page.title, title);
        await page.press("Cancel");
    }
    await page.choose("Open", number("docs"));
    assert.deepEqual(names(page), ["猫🐈", "100% #1 + ü.md", "a & b.txt"]);
});

test("A folder on S3 that can't be copied whole for a new name leaves no copies, and can be tried again", async () => {
    const server = madeS3({ "docs/a.txt": "a", "docs/b.txt": "b" });
    let isBroken = true;
    const instead = ({ headers }: Request) =>
        isBroken && headers.get("x-amz-copy-source")?.endsWith("b.txt")
            ? refusal(403, "InvalidObjectState")
            : undefined;
    const page = await openPlace(await startWith(server, {}, instead));
    await tick(page, "docs");
    await page.press("Rename…");
    await page.fill("Name", "old");
    await assert.rejects(page.press("Rename"), /It is in an archive\. Have the service bring it back first/);
    await until(() => !server.files.has("old/a.txt"));
    assert.deepEqual(textsOf(server.files), { "docs/a.txt": "a", "docs/b.txt": "b" });
    isBroken = false;
    await page.press("Rename");
    assert.deepEqual(textsOf(server.files), { "old/a.txt": "a", "old/b.txt": "b" });
});

test("Of a long way, the folders after the first have one button together", async () => {
    const page = await openPlace(await startWith(madeDav({ "a/b/c/d/e/f.txt": "" })));
    for (const name of ["a", "b", "c", "d"]) await open(page, name);
    assert.deepEqual(page.buttons.slice(0, 5), ["Cloud", "a", "b", "c", "d"]);
    await open(page, "e");
    assert.deepEqual(page.buttons.slice(0, 5), ["Cloud", "…", "c", "d", "e"]);
    await page.press("…");
    assert.deepEqual(names(page), ["c"]);
});

test("The folder that is open stays in sight when another one can't be opened", async () => {
    const server = madeDav(FILES);
    const page = await openPlace(await startWith(server));
    server.files.delete("docs/a & b.txt");
    server.files.delete("docs/100% #1 + ü.md");
    server.files.delete("docs/猫🐈/deep.txt");
    await assert.rejects(open(page, "docs"), /There is no such file or folder on the server/);
    assert.ok(names(page).includes("docs"));
    await page.press("Cloud");
    assert.deepEqual(names(page), ["file 9.txt", "file 10.txt"]);
});

test("In a list of buckets there is nothing to change", async () => {
    const made = madeS3(FILES);
    const { server } = made;
    assert.ok(server.access.kind === "s3");
    server.access.bucket = "";
    const page = await openPlace(await startWith(made));
    assert.deepEqual(names(page), ["photos"]);
    await tick(page, "photos");
    for (const label of ["New folder…", "Rename…", "Delete…"]) {
        await assert.rejects(page.press(label), /can't be pressed now/);
    }
    assert.deepEqual(page.menu(0), ["Open", "Download…"]);
    await open(page, "photos");
    assert.ok(names(page).includes("docs"));
});
