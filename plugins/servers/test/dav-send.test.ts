// Tests what becomes of a file whose way to a WebDAV server breaks off. Some servers keep the half of it, and that is
// removed. What somebody else has put there meanwhile stays.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Page } from "glint/test";
import { joined } from "../bytes.ts";
import { davOf } from "../dav/dav.ts";
import { madeDav } from "./made-dav.ts";
import { bytesOf, manyBytes, startWith, until, type Made } from "./made.ts";

const DONE = "Send here";
const TAKEN = "There is something with this name already";

const MB = 1 << 20;

type Bytes = Uint8Array<ArrayBuffer>;

/** Sends `file` to a server where the connection breaks off, and which has the bytes that are `there` then, if any. */
async function breaksOff(server: Made, file: Bytes, there?: Bytes): Promise<Page> {
    let isBroken = true;
    const instead = ({ method }: Request) => {
        if (!isBroken || method !== "PUT") return undefined;
        isBroken = false;
        if (there) server.files.set("a.bin", there);
        throw new Error("The connection broke off");
    };
    const page = await pageFor(server, file, instead);
    await assert.rejects(page.press(DONE), /The connection broke off/);
    return page;
}

let servers = 0;

/** The page that sends `data`. Each server has an address of its own, as the plugin knows by that what broke off. */
async function pageFor(server: Made, data: Bytes, instead?: (request: Request) => Response | undefined): Promise<Page> {
    const { access } = server.server;
    assert.ok(access.kind === "webdav");
    access.address = access.address.replace("cloud", `cloud-${(servers += 1)}`);
    const glint = await startWith(server, { files: { "C:\\Mine\\a.bin": { data } } }, instead);
    const page = await glint.run("Send to a server…", "C:\\Mine\\a.bin");
    await page.open(0);
    return page;
}

/** A server that doesn't know this `header`. */
function madeWithout(header: string): Made {
    const server = madeDav({});
    const network = async (request: Request) => {
        const { method, url, headers } = request;
        headers.delete(header);
        const body = ["GET", "HEAD"].includes(method) ? undefined : await request.arrayBuffer();
        return server.network(new Request(url, { method, headers, body }));
    };
    return { ...server, network };
}

/** The same bytes but for the one that is `at` this place. */
const changed = (bytes: Bytes, at: number) => bytes.with(at, bytes[at] ^ 1);

/** Whether both are the same. An `assert` that fails would write out millions of bytes. */
const areSame = (one: Bytes | undefined, other: Bytes) =>
    one?.length === other.length && one.every((byte, at) => byte === other[at]);

test("What somebody else has put there stays, though it begins as the file whose way there broke off", async () => {
    const file = manyBytes(3 * MB);
    const large = manyBytes(20 * MB);
    const cases: Record<string, [Bytes, Bytes]> = {
        "a longer one": [file, joined([file, bytesOf("more")])],
        "one that is as long": [file, changed(file, file.length - 1)],
        "a shorter one": [file, changed(file, 2 * MB - 1).slice(0, 2 * MB)],
        "a large one": [large, changed(large, 12 * MB - 1).slice(0, 12 * MB)],
    };
    for (const [what, [mine, theirs]] of Object.entries(cases)) {
        // As rclone's, it writes over what is there, whatever a request says.
        const server = madeWithout("if-none-match");
        const page = await breaksOff(server, mine, theirs);
        await page.press("Try the rest again");
        assert.ok(areSame(server.files.get("a.bin"), theirs), what);
        assert.deepEqual(page.rows, [["a.bin", TAKEN]], what);
        assert.ok(!server.asked.some((request) => /^(PUT|DELETE)/.test(request)), what);
    }
});

test("A half that came in several parts is removed", async () => {
    const file = manyBytes(4 * MB);
    const server = madeDav({});
    await breaksOff(server, file, file.slice(0, 2.5 * MB));
    await until(() => server.files.size === 0);
});

test("A half that nobody can look at just then is still known as one the next time", async () => {
    const file = manyBytes(4 * MB);
    const server = madeDav({});
    const { network } = server;
    let isBusy = true;
    server.network = async (request) => {
        if (!isBusy || request.method !== "GET") return network(request);
        isBusy = false;
        return new Response(null, { status: 503 });
    };
    const page = await breaksOff(server, file, file.slice(0, 2 * MB));
    await page.press("Try the rest again");
    assert.deepEqual(page.notices, ["1 file sent to “Cloud”"]);
    assert.ok(areSame(server.files.get("a.bin"), file));
});

test("A server that gives a page for what isn't there gets the file all the same", async () => {
    const file = manyBytes(MB);
    const server = madeDav({});
    const { network } = server;
    server.network = async (request) => {
        const answer = await network(request);
        return request.method === "GET" && answer.status === 404 ? new Response("<!doctype html>") : answer;
    };
    const page = await breaksOff(server, file);
    await page.press("Try the rest again");
    assert.deepEqual(page.notices, ["1 file sent to “Cloud”"]);
    assert.ok(areSame(server.files.get("a.bin"), file));
});

test("A file that has come whole though its answer never came stays, and is sent over the next time", async () => {
    for (const file of [manyBytes(20 * MB), bytesOf("mine"), bytesOf("")]) {
        const server = madeDav({});
        const page = await breaksOff(server, file, file.slice());
        await page.press("Try the rest again");
        assert.deepEqual(page.notices, ["1 file sent to “Cloud”"]);
        assert.ok(areSame(server.files.get("a.bin"), file));
        assert.ok(!server.asked.some((request) => request.startsWith("DELETE")));
    }
});

test("Of a large half, only the beginning and the end are looked at", async () => {
    const file = manyBytes(20 * MB);
    const server = madeDav({});
    const { network } = server;
    const ranges: (string | null)[] = [];
    server.network = async (request) => {
        if (request.method === "GET") ranges.push(request.headers.get("range"));
        return network(request);
    };
    await breaksOff(server, file, file.slice(0, 12 * MB));
    await until(() => server.files.size === 0);
    assert.deepEqual(ranges, [null, `bytes=${8 * MB}-${12 * MB - 1}`]);
});

test("Where a server knows no parts of files, a large half is compared from its beginning on", async () => {
    const file = manyBytes(20 * MB);
    const half = file.slice(0, 12 * MB);
    for (const [there, isHalf] of [
        [half, true],
        [changed(half, 6 * MB), false],
    ] as const) {
        const server = madeWithout("range");
        const page = await breaksOff(server, file, there);
        await page.press("Try the rest again");
        assert.ok(areSame(server.files.get("a.bin"), isHalf ? file : there));
    }
});

test("What is longer than what went off isn't a half of it, though it is the same file", async () => {
    const file = manyBytes(20 * MB);
    const server = madeDav({});
    const page = await pageFor(server, file);
    page.stop(({ done = 0 }) => done > 0 && done < file.length);
    await page.press(DONE);
    assert.equal(page.title, "Not all is there yet");
    server.files.set("a.bin", file);
    await page.press("Try the rest again");
    assert.deepEqual(page.rows, [["a.bin", TAKEN]]);
    assert.ok(!server.asked.some((request) => request.startsWith("DELETE")));
});

test("A file that goes off once more for a new sign-in is counted once", async () => {
    const data = manyBytes(10 * MB);
    const server = madeDav({}, "Digest");
    const glint = await startWith(server, { files: { "C:\\a.bin": { data } } });
    const { access } = server.server;
    assert.ok(access.kind === "webdav");
    // It hears how to sign in only once the file has gone off.
    const remote = davOf(access, server.secret, async (work) => void (await work()));
    let all = 0;
    await remote.write("/files/a.bin", glint.item("C:\\a.bin"), async (count) => void (all += count), true);
    assert.deepEqual(server.asked, ["PUT /files/a.bin", "PUT /files/a.bin"]);
    assert.equal(all, data.length);
    assert.ok(areSame(server.files.get("a.bin"), data));
});
