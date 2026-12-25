// Tests that a new file on S3 never goes over one that somebody else has put there meanwhile. Not each service helps
// with that.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Page } from "glint/test";
import { madeS3, refusal, type MadeS3 } from "./made-s3.ts";
import { bytesOf, manyBytes, startWith, textsOf, until } from "./made.ts";

const DONE = "Send here";
const TAKEN = "There is something with this name already";

const BIG = manyBytes(20_000_000);

type Answer = (request: Request) => Response | undefined | Promise<Response | undefined>;

/** The page that sends `files` to a service. */
async function pageFor(server: MadeS3, files: Record<string, string | Uint8Array>, instead?: Answer): Promise<Page> {
    const all = Object.entries(files).map(([name, data]) => [`C:\\Mine\\${name}`, { data }]);
    const glint = await startWith(server, { files: Object.fromEntries(all) }, instead);
    const page = await glint.run("Send to a server…", ...all.map(([path]) => String(path)));
    await page.open(0);
    return page;
}

/** Whether a request is the one that puts a file there: that for a small one, or the last for a large one. */
const isLast = ({ method, url }: Request) =>
    (method === "PUT" && !url.includes("partNumber")) || (method === "POST" && url.includes("uploadId"));

const hasCondition = ({ headers }: Request) => headers.has("if-none-match");

test("A large file never goes over one that somebody else has put there while it was sent", async () => {
    const services: Record<string, { isOld?: boolean; isWhen: (request: Request) => boolean; answer?: Answer }> = {
        // Nobody but the service itself can see it then.
        "one that knows conditions": { isWhen: isLast },
        "one that refuses them": {
            isWhen: isLast,
            answer: (request) => (hasCondition(request) ? refusal(501, "NotImplemented") : undefined),
        },
        "one that heeds none and doesn't say so": { isOld: true, isWhen: ({ url }) => url.includes("partNumber=2") },
    };
    for (const [service, { isOld, isWhen, answer }] of Object.entries(services)) {
        const server = madeS3({}, 1000, isOld);
        const page = await pageFor(server, { "big.bin": BIG }, (request) => {
            if (isWhen(request)) server.files.set("big.bin", bytesOf("theirs"));
            return answer?.(request);
        });
        await page.press(DONE);
        assert.deepEqual(page.rows, [["big.bin", TAKEN]], service);
        assert.deepEqual(textsOf(server.files), { "big.bin": "theirs" }, service);
        await until(() => server.parts.size === 0);
        // The next time, that is seen before anything is sent.
        server.asked.length = 0;
        await page.press("Try the rest again");
        assert.deepEqual(page.rows, [["big.bin", TAKEN]], service);
        assert.deepEqual([...new Set(server.asked.map((request) => request.split(" ")[0]))], ["GET"], service);
    }
});

test("A service that refuses the condition gets its files without it, and isn't asked with it each time", async () => {
    // One doesn't know the header, another one a value of it, and to a third one it came without it.
    const answers: [number, string][] = [
        [501, "NotImplemented"],
        [400, "InvalidArgument"],
        [403, "SignatureDoesNotMatch"],
    ];
    const small = Object.fromEntries(Array.from({ length: 12 }, (_, at) => [`${at}.txt`, `text ${at}`]));
    for (const answer of answers) {
        const server = madeS3({});
        let refused = 0;
        const page = await pageFor(server, { ...small, "big.bin": BIG }, (request) => {
            if (!hasCondition(request)) return undefined;
            refused += 1;
            return refusal(...answer);
        });
        await page.press(DONE);
        assert.deepEqual(page.notices, ["13 files sent to “Buckets”"], answer[1]);
        assert.deepEqual(server.files.get("big.bin"), BIG);
        server.files.delete("big.bin");
        assert.deepEqual(textsOf(server.files), small);
        // Four of them are on their way at once.
        assert.ok(refused <= 4, `${refused} files were sent twice`);
    }
});

test("A refusal that says nothing of the condition for small files doesn't take it from the next of them", async () => {
    const small = Object.fromEntries(Array.from({ length: 8 }, (_, at) => [`b${at}.txt`, "mine"]));
    const theirs = Object.fromEntries(Object.keys(small).map((name) => [name, "theirs"]));
    // A slow line, and a service that knows the condition only for files in one piece.
    const cases: Record<string, [number, string]> = {
        "a.txt": [400, "RequestTimeout"],
        "a.bin": [501, "NotImplemented"],
    };
    for (const [first, answer] of Object.entries(cases)) {
        const server = madeS3({});
        const isBig = first === "a.bin";
        let isRefused = false;
        const page = await pageFor(server, { [first]: isBig ? BIG : "mine", ...small }, async (request) => {
            const name = new URL(request.url).pathname.replace("/photos/", "");
            if (!isLast(request)) return undefined;
            if (name in small) {
                // They would be there long before the large one.
                await until(() => (isBig ? server.files.has(first) : isRefused));
                server.files.set(name, bytesOf("theirs"));
            }
            if (name !== first || isRefused) return undefined;
            isRefused = true;
            return refusal(...answer);
        });
        await page.press(DONE);
        const rows = Object.keys(small).map((name) => [name, TAKEN]);
        assert.equal(server.files.delete(first), isBig);
        assert.deepEqual(page.rows.slice(isBig ? 0 : 1), rows, first);
        assert.deepEqual(textsOf(server.files), theirs, first);
    }
});

test("On such a service, a small file doesn't go over one that has come there either", async () => {
    const server = madeS3({});
    const page = await pageFor(server, { "a.txt": "mine", "b.txt": "mine" }, (request) => {
        if (request.method === "PUT") server.files.set("b.txt", bytesOf("theirs"));
        return hasCondition(request) ? refusal(501, "NotImplemented") : undefined;
    });
    await page.press(DONE);
    assert.deepEqual(page.rows, [["b.txt", TAKEN]]);
    assert.deepEqual(textsOf(server.files), { "a.txt": "mine", "b.txt": "theirs" });
});

test("A key that may only list whole folders can send all the same, and writes over nothing", async () => {
    const server = madeS3({});
    const files = { "a.txt": "mine", "b.txt": "mine", "big.bin": BIG, "large.bin": BIG };
    const page = await pageFor(server, files, (request) => {
        const { pathname, searchParams } = new URL(request.url);
        const name = pathname.replace("/photos/", "");
        if (isLast(request) && ["b.txt", "large.bin"].includes(name)) server.files.set(name, bytesOf("theirs"));
        return searchParams.get("prefix") ? refusal(403, "AccessDenied") : undefined;
    });
    await page.press(DONE);
    assert.deepEqual(page.rows, [
        ["b.txt", TAKEN],
        ["large.bin", TAKEN],
    ]);
    assert.deepEqual(server.files.get("big.bin"), BIG);
    server.files.delete("big.bin");
    assert.deepEqual(textsOf(server.files), { "a.txt": "mine", "b.txt": "theirs", "large.bin": "theirs" });
});

test("What a service refuses for another reason keeps that reason", async () => {
    for (const [status, code, reason] of [
        [403, "AccessDenied", "This key isn't allowed to do that"],
        [409, "ConditionalRequestConflict", "The service didn't do it: In its words"],
        [503, "SlowDown", "The service didn't do it: In its words"],
    ] as const) {
        const page = await pageFor(madeS3({}), { "a.txt": "a", "big.bin": BIG }, (request) =>
            isLast(request) ? refusal(status, code) : undefined,
        );
        await page.press(DONE);
        assert.deepEqual(page.rows, [
            ["a.txt", reason],
            ["big.bin", reason],
        ]);
    }
});

test("A file that is there though its answer never came isn't somebody else's", async () => {
    for (const [name, data] of Object.entries({ "a.txt": bytesOf("mine"), "none.txt": bytesOf(""), "big.bin": BIG })) {
        const server = madeS3({});
        let isBroken = true;
        const page = await pageFor(server, { [name]: data }, async (request) => {
            if (!isBroken || !isLast(request)) return undefined;
            isBroken = false;
            await server.network(request);
            throw new Error("The connection broke off");
        });
        await assert.rejects(page.press(DONE), /The connection broke off/);
        assert.deepEqual(page.rows, [[name, "The connection broke off"]]);
        server.asked.length = 0;
        await page.press("Try the rest again");
        assert.deepEqual(page.notices, ["1 file sent to “Buckets”"]);
        assert.deepEqual([...server.files], [[name, data]]);
        assert.ok(!server.asked.some((request) => request.startsWith("POST")), name);
    }
});

test("A file of the same size is somebody else's when a byte of it differs, or when nobody can read it", async () => {
    const theirs = BIG.slice();
    theirs[theirs.length - 1] ^= 1;
    const closed = ({ url }: Request) => (url.endsWith("/big.bin") ? refusal(403, "AccessDenied") : undefined);
    for (const [data, answer] of [[theirs], [BIG, closed]] as const) {
        const server = madeS3({});
        const page = await pageFor(server, { "big.bin": BIG }, (request) => {
            // It comes there once the folder was listed.
            if (request.url.includes("prefix=big.bin")) server.files.set("big.bin", data);
            return answer?.(request);
        });
        await page.press(DONE);
        assert.deepEqual(page.rows, [["big.bin", TAKEN]]);
        assert.ok(!server.asked.some((request) => request.startsWith("POST")));
    }
});
