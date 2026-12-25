// Tests “Send to a server…”: what goes there, what becomes of names that are taken, and what is left if it breaks off.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Glint, Page } from "glint/test";
import { madeDav } from "./made-dav.ts";
import { madeS3 } from "./made-s3.ts";
import { bytesOf, manyBytes, open, read, startWith, textsOf, until } from "./made.ts";

const FILES = {
    "C:\\Mine\\a.txt": "new a",
    "C:\\Mine\\100% #1 + ü.txt": "odd",
    "C:\\Mine\\docs\\b.txt": "new b",
    "C:\\Mine\\docs\\deep\\c.txt": "new c",
    "C:\\Mine\\docs\\none\\": null,
};

const DONE = "Send here";

/** Chooses the command for the items at `paths`, and opens the only server. */
async function begin(glint: Glint, ...paths: string[]): Promise<Page> {
    const page = await glint.run("Send to a server…", ...paths.map((path) => `C:\\Mine\\${path}`));
    await page.open(0);
    return page;
}

for (const [kind, made] of Object.entries({ WebDAV: madeDav, S3: madeS3 })) {
    test(`${kind}: files and whole folders go into the folder that is open`, async () => {
        const server = made({ "in/here.txt": "here" });
        const glint = await startWith(server, { files: FILES });
        const page = await begin(glint, "a.txt", "100% #1 + ü.txt", "docs");
        assert.equal(page.title, `Send to “${server.server.name}”`);
        assert.ok(read(page).includes("3 items go into the folder that is open here."));
        await open(page, "in");
        await page.press(DONE);
        assert.deepEqual(page.notices, [`4 files sent to “${server.server.name}”`]);
        assert.ok(!page.isOpen);
        assert.ok(page.progress.some(({ text }) => text === "7 files and folders so far"));
        assert.ok(page.progress.some(({ of, text }) => of === 18 && text?.includes(" of 18 B: ")));
        const { "in/docs/": _, "in/docs/deep/": __, ...texts } = textsOf(server.files);
        assert.deepEqual(texts, {
            "in/100% #1 + ü.txt": "odd",
            "in/a.txt": "new a",
            "in/docs/b.txt": "new b",
            "in/docs/deep/c.txt": "new c",
            "in/docs/none/": "",
            "in/here.txt": "here",
        });
    });

    const TAKEN = { "a.txt": "old a", "docs/b.txt": "old b", "docs/old.txt": "old" };
    const outcomes = {
        "Keep both": {
            "a (2).txt": "new a",
            "a.txt": "old a",
            "docs (2)/b.txt": "new b",
            "docs (2)/deep/c.txt": "new c",
            "docs/b.txt": "old b",
            "docs/old.txt": "old",
        },
        Replace: { "a.txt": "new a", "docs/b.txt": "new b", "docs/deep/c.txt": "new c", "docs/old.txt": "old" },
        Skip: { "a.txt": "old a", "docs/b.txt": "old b", "docs/deep/c.txt": "new c", "docs/old.txt": "old" },
    };
    for (const [choice, texts] of Object.entries(outcomes)) {
        test(`${kind}: “${choice}” does that with names that are taken, in folders too`, async () => {
            const server = made(TAKEN);
            const page = await begin(await startWith(server, { files: FILES }), "a.txt", "docs");
            await page.fill("When a name is taken", choice);
            await page.press(DONE);
            for (const path of server.files.keys()) if (path.endsWith("/")) server.files.delete(path);
            assert.deepEqual(textsOf(server.files), texts);
            const told = choice === "Skip" ? ["2 files were there already"] : [];
            assert.deepEqual(page.notices.slice(1), told);
        });
    }

    test(`${kind}: a file never takes the place of a folder, nor a folder that of a file`, async () => {
        const server = made({ "a.txt/in it.txt": "in a folder", docs: "a file" });
        const page = await begin(await startWith(server, { files: FILES }), "a.txt", "docs");
        await page.fill("When a name is taken", "Replace");
        await page.press(DONE);
        const texts = textsOf(server.files);
        assert.deepEqual([texts.docs, texts["a.txt/in it.txt"]], ["a file", "in a folder"]);
        assert.deepEqual([texts["a (2).txt"], texts["docs (2)/b.txt"]], ["new a", "new b"]);
    });

    test(`${kind}: two files of one name from two folders are both sent`, async () => {
        const server = made({ "a.txt": "old a" });
        const files = { ...FILES, "C:\\Mine\\other\\A.txt": "another" };
        const page = await begin(await startWith(server, { files }), "a.txt", "other\\A.txt");
        await page.fill("When a name is taken", "Replace");
        await page.press(DONE);
        assert.deepEqual(textsOf(server.files), { "A (2).txt": "another", "a.txt": "new a" });
        const empty = made({});
        await (await begin(await startWith(empty, { files }), "a.txt", "other\\A.txt")).press(DONE);
        assert.deepEqual(textsOf(empty.files), { "A (2).txt": "another", "a.txt": "new a" });
    });

    test(`${kind}: of two names that differ only in capitals, only the one that a file has is replaced`, async () => {
        const files = { ...FILES, "C:\\Mine\\other\\A.txt": "new A" };
        for (const [path, texts] of [
            ["a.txt", { "A.txt": "old A", "a.txt": "new a" }],
            ["other\\A.txt", { "A.txt": "new A", "a.txt": "old a" }],
        ] as const) {
            const server = made({ "A.txt": "old A", "a.txt": "old a" });
            const page = await begin(await startWith(server, { files }), path);
            await page.fill("When a name is taken", "Replace");
            await page.press(DONE);
            assert.deepEqual(textsOf(server.files), texts);
        }
    });

    test(`${kind}: a large file is right to the last byte`, async () => {
        const bytes = manyBytes(20_000_001);
        const server = made({});
        const files = { "C:\\Mine\\big.bin": { data: bytes } };
        const page = await begin(await startWith(server, { files }), "big.bin");
        await page.press(DONE);
        assert.deepEqual(server.files.get("big.bin"), bytes);
        assert.equal(page.progress.at(-1)?.of, bytes.length);
    });

    test(`${kind}: what fails is named, and only that is sent again`, async () => {
        const server = made({});
        let isFull = true;
        const instead = ({ method, url }: Request) =>
            isFull && method === "PUT" && url.endsWith("b.txt") ? new Response(null, { status: 507 }) : undefined;
        const page = await begin(await startWith(server, { files: FILES }, instead), "a.txt", "docs");
        await page.press(DONE);
        assert.equal(page.title, "Not all is there yet");
        assert.deepEqual(page.rows, [["docs/b.txt", "There is no room left on the server"]]);
        isFull = false;
        server.asked.length = 0;
        await page.press("Try the rest again");
        assert.deepEqual(server.asked, [`PUT ${kind === "S3" ? "/photos" : "/files"}/docs/b.txt`]);
        assert.deepEqual(page.notices, [`3 files sent to “${server.server.name}”`]);
    });

    test(`${kind}: a file that somebody else has put there in the meantime isn't written over`, async () => {
        const server = made({});
        const instead = ({ method }: Request) => {
            if (method === "PUT") server.files.set("a.txt", bytesOf("old a"));
            return undefined;
        };
        const page = await begin(await startWith(server, { files: FILES }, instead), "a.txt");
        await page.press(DONE);
        assert.deepEqual(page.rows, [["a.txt", "There is something with this name already"]]);
        assert.deepEqual(textsOf(server.files), { "a.txt": "old a" });
    });

    test(`${kind}: a folder can be made before anything is sent`, async () => {
        const server = made({ "a.txt": "a" });
        const page = await begin(await startWith(server, { files: FILES }), "a.txt");
        await page.press("New folder…");
        await page.fill("Name", "2026");
        await page.press("Make it");
        await open(page, "2026");
        await page.press(DONE);
        assert.equal(textsOf(server.files)["2026/a.txt"], "new a");
    });
}

test("One file is named on the page before it is sent, with whatever is in its name", async () => {
    const files = { "C:\\Mine\\[a] *b*.txt": "" };
    const page = await begin(await startWith(madeDav({}), { files }), "[a] *b*.txt");
    assert.ok(read(page).includes("“[a] *b*.txt” goes into the folder that is open here."));
    assert.ok(page.texts.some((text) => text.includes("\\*b\\*")));
});

test("On a WebDAV server, each folder is made once and before what goes into it", async () => {
    const server = madeDav({});
    const files = Object.fromEntries(Array.from({ length: 12 }, (_, at) => [`C:\\Mine\\docs\\deep\\${at}.txt`, ""]));
    const instead = async ({ url }: Request) => {
        if (url.endsWith("/docs/")) await new Promise((done) => setTimeout(done, 20));
        return undefined;
    };
    const page = await begin(await startWith(server, { files }, instead), "docs");
    server.asked.length = 0;
    await page.press(DONE);
    assert.deepEqual(server.asked.slice(0, 3), ["PROPFIND /files/", "MKCOL /files/docs/", "MKCOL /files/docs/deep/"]);
    assert.equal(server.asked.length, 15);
});

test("S3 has no folders, so only one with nothing in it is made", async () => {
    const server = madeS3({});
    const page = await begin(await startWith(server, { files: FILES }), "docs");
    await page.press(DONE);
    assert.deepEqual([...server.files.keys()].sort(), ["docs/b.txt", "docs/deep/c.txt", "docs/none/"]);
});

test("A WebDAV server hears when a file was changed, and how long it is", async () => {
    const heard: (string | null)[] = [];
    const modified = new Date("2026-01-02T03:04:05Z");
    const page = await begin(
        await startWith(
            madeDav({}),
            { files: { "C:\\Mine\\a.txt": { data: "abc", modified } } },
            ({ headers, method }) => {
                if (method === "PUT") heard.push(headers.get("x-oc-mtime"), headers.get("content-length"));
                return undefined;
            },
        ),
        "a.txt",
    );
    await page.press(DONE);
    assert.deepEqual(heard, ["1767323045", "3"]);
});

test("When an upload to a WebDAV server breaks off, the half that it keeps is removed", async () => {
    const server = madeDav({});
    const instead = ({ method }: Request) => {
        if (method !== "PUT") return undefined;
        server.files.set("a.txt", bytesOf("new"));
        throw new Error("The connection broke off");
    };
    const page = await begin(await startWith(server, { files: FILES }, instead), "a.txt");
    await assert.rejects(page.press(DONE), /The connection broke off/);
    assert.deepEqual(page.rows, [["a.txt", "The connection broke off"]]);
    await until(() => server.files.size === 0);
});

test("When an upload to a WebDAV server breaks off, what somebody else has put there meanwhile stays", async () => {
    const server = madeDav({});
    let isBroken = true;
    const instead = ({ method }: Request) => {
        if (!isBroken || method !== "PUT") return undefined;
        isBroken = false;
        server.files.set("a.txt", bytesOf("theirs"));
        throw new Error("The connection broke off");
    };
    const page = await begin(await startWith(server, { files: FILES }, instead), "a.txt");
    await assert.rejects(page.press(DONE), /The connection broke off/);
    await page.press("Try the rest again");
    assert.deepEqual(textsOf(server.files), { "a.txt": "theirs" });
    assert.deepEqual(page.rows, [["a.txt", "There is something with this name already"]]);
});

test("Who sends a file again at once doesn't lose it to that", async () => {
    const server = madeDav({});
    let isBroken = true;
    const instead = ({ method }: Request) => {
        if (!isBroken || method !== "PUT") return undefined;
        isBroken = false;
        server.files.set("a.txt", bytesOf("new"));
        throw new Error("The connection broke off");
    };
    const page = await begin(await startWith(server, { files: FILES }, instead), "a.txt");
    await assert.rejects(page.press(DONE), /The connection broke off/);
    await page.press("Try the rest again");
    assert.deepEqual(server.asked.slice(-2), ["DELETE /files/a.txt", "PUT /files/a.txt"]);
    assert.deepEqual(textsOf(server.files), { "a.txt": "new a" });
});

test("When that half can't be removed, the whole file goes over it the next time", async () => {
    const server = madeDav({});
    const instead = ({ method }: Request) => {
        const isFirst = !server.files.has("a.txt");
        if (method !== "DELETE" && (method !== "PUT" || !isFirst)) return undefined;
        server.files.set("a.txt", bytesOf("new"));
        throw new Error("The connection broke off");
    };
    const page = await begin(await startWith(server, { files: FILES }, instead), "a.txt");
    await assert.rejects(page.press(DONE), /The connection broke off/);
    await page.press("Try the rest again");
    assert.deepEqual(textsOf(server.files), { "a.txt": "new a" });
});

test("When a file that was to be replaced breaks off, nothing is removed", async () => {
    const server = madeDav({ "a.txt": "old" });
    const instead = ({ method }: Request) => {
        if (method === "PUT") throw new Error("The connection broke off");
        return undefined;
    };
    const page = await begin(await startWith(server, { files: FILES }, instead), "a.txt");
    await page.fill("When a name is taken", "Replace");
    await assert.rejects(page.press(DONE), /The connection broke off/);
    await new Promise((done) => setTimeout(done, 700));
    assert.ok(!server.asked.some((request) => request.startsWith("DELETE")));
});

test("The parts of a large file that never became whole are removed from S3", async () => {
    const server = madeS3({});
    let isBroken = true;
    const instead = ({ method, url }: Request) =>
        isBroken && method === "PUT" && url.includes("partNumber=2") ? new Response(null, { status: 507 }) : undefined;
    const data = manyBytes(20_000_000);
    const glint = await startWith(server, { files: { "C:\\Mine\\big.bin": { data } } }, instead);
    const page = await begin(glint, "big.bin");
    await page.press(DONE);
    assert.deepEqual(page.rows, [["big.bin", "There is no room left on the server"]]);
    assert.deepEqual([...glint.stored.keys()], ["servers", "left on s3"]);
    await until(() => server.parts.size === 0);
    await until(() => !glint.stored.has("left on s3"));
    isBroken = false;
    await page.press("Try the rest again");
    assert.deepEqual(server.files.get("big.bin"), data);
});

test("Parts that couldn't be removed then are removed the next time the server is opened", async () => {
    const made = madeS3({});
    made.parts.set("old", new Map());
    made.parts.set("of another program", new Map());
    const server = { ...made.server, id: "cut" };
    const stored = { servers: [server], "left on cut": ['["photos/big.bin","old"]', '["photos/big.bin","gone"]'] };
    const secrets = { "server cut": made.secret };
    const glint = await startWith(made, { files: FILES, stored, secrets });
    await begin(glint, "a.txt");
    assert.deepEqual([...made.parts.keys()], ["of another program"]);
    assert.ok(!glint.stored.has("left on cut"));
});
