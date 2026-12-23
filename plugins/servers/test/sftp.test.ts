// Tests the conversation in SFTP, and what is listed, read, renamed and removed by it.

import assert from "node:assert/strict";
import { test } from "node:test";
import { joined } from "../bytes.ts";
import type { Entry } from "../remote.ts";
import { filesOf } from "../sftp/files.ts";
import { KIND, eight, packet, packetsIn, readerOf } from "../sftp/packets.ts";
import { sessionWith, type Carrier } from "../sftp/session.ts";
import { connect, madeSftp, type Habits } from "./made-sftp.ts";
import { bytesOf, inTurn, manyBytes, until } from "./made.ts";

const listed = async (all: AsyncIterable<Entry[]>) => (await Array.fromAsync(all)).flat();
const whole = async (parts: AsyncIterable<Uint8Array>) => joined(await Array.fromAsync(parts));
const textOf = async (parts: AsyncIterable<Uint8Array>) => new TextDecoder().decode(await whole(parts));

const file = (path: string, size?: number): Entry => ({ name: "", path, isFolder: false, size });

const NOBODY = async () => {};

/**
 * What the `sftp-server` of OpenSSH 10.6 that comes with Git for Windows wrote for the requests in the test below: in one
 * folder were a folder, two files and a link to that folder. Only the name of their owner is another one.
 */
const RECORDED = `
AAABPgIAAAADAAAAGHBvc2l4LXJlbmFtZUBvcGVuc3NoLmNvbQAAAAExAAAAE3N0YXR2ZnNAb3BlbnNzaC5jb20AAAABMgAAABRmc3RhdHZmc0
BvcGVuc3NoLmNvbQAAAAEyAAAAFGhhcmRsaW5rQG9wZW5zc2guY29tAAAAATEAAAARZnN5bmNAb3BlbnNzaC5jb20AAAABMQAAABRsc2V0c3Rh
dEBvcGVuc3NoLmNvbQAAAAExAAAAEmxpbWl0c0BvcGVuc3NoLmNvbQAAAAExAAAAF2V4cGFuZC1wYXRoQG9wZW5zc2guY29tAAAAATEAAAAJY2
9weS1kYXRhAAAAATEAAAAOaG9tZS1kaXJlY3RvcnkAAAABMQAAAB51c2Vycy1ncm91cHMtYnktaWRAb3BlbnNzaC5jb20AAAABMQAAAA1mAAAA
AQAAAAQAAAAAAAAClWgAAAACAAAABgAAAAEuAAAAOWRyd3hyLXhyLXggICAgMSBvd25lciAgICAxOTc2MDkgICAgICAgICAgMCBEZWMgMjMgMD
k6MzUgLgAAAA8AAAAAAAAAAAADA+kAAwPpAABB7Wsra5RrK2uUAAAAAi4uAAAAOmRyd3hyLXhyLXggICAgMSBvd25lciAgICAxOTc2MDkgICAg
ICAgICAgMCBEZWMgMjMgMDk6MzUgLi4AAAAPAAAAAAAAAAAAAwPpAAMD6QAAQe1rK2uUaytrlAAAAARkb2NzAAAAPGRyd3hyLXhyLXggICAgMS
Bvd25lciAgICAxOTc2MDkgICAgICAgICAgMCBGZWIgIDMgIDIwMjYgZG9jcwAAAA8AAAAAAAAAAAADA+kAAwPpAABB7WmBy+5pgcvuAAAABWVt
cHR5AAAAPS1ydy1yLS1yLS0gICAgMSBvd25lciAgICAxOTc2MDkgICAgICAgICAgMCBGZWIgIDMgIDIwMjYgZW1wdHkAAAAPAAAAAAAAAAAAAw
PpAAMD6QAAgaRpgcvuaYHL7gAAABNHcsO2w59lIOeMq/CfkIgudHh0AAAASy1ydy1yLS1yLS0gICAgMSBvd25lciAgICAxOTc2MDkgICAgICAg
ICAxOSBGZWIgIDMgIDIwMjYgR3LDtsOfZSDnjKvwn5CILnR4dAAAAA8AAAAAAAAAEwADA+kAAwPpAACBpGmBy+5pgcvuAAAAB3RvIGRvY3MAAA
A/bHJ3eHJ3eHJ3eCAgICAxIG93bmVyICAgIDE5NzYwOSAgICAgICAgIDc2IERlYyAyMyAwOTozNSB0byBkb2NzAAAADwAAAAAAAABMAAMD6QAD
A+kAAKH/aytrlGsra5QAAAAlaQAAAAMAAAAPAAAAAAAAAAAAAwPpAAMD6QAAQe1pgcvuaYHL7gAAABxlAAAABAAAAAEAAAALRW5kIG9mIGZpbG
UAAAAAAAAAGGUAAAAFAAAAAAAAAAdTdWNjZXNzAAAAAAAAAA1mAAAABgAAAAQAAAAAAAAAHGcAAAAHAAAAE0hlbGxvIGZyb20gYSBzZXJ2ZXIA
AAAcZQAAAAgAAAABAAAAC0VuZCBvZiBmaWxlAAAAAAAAABhlAAAACQAAAAAAAAAHU3VjY2VzcwAAAAA=`;

/** Gives the answers of a conversation that was recorded, each once something was asked. */
function replayed(answers: Uint8Array[]): Carrier {
    let asks = Promise.withResolvers<void>();
    return {
        heard: (async function* () {
            for (const answer of answers) {
                await asks.promise;
                asks = Promise.withResolvers();
                yield answer;
            }
        })(),
        says: () => asks.resolve(),
        end() {},
    };
}

test("A folder and a file are read as OpenSSH's own server writes them", async () => {
    const recorded = Uint8Array.from(atob(RECORDED.replace(/\s/g, "")), (letter) => letter.charCodeAt(0));
    const answers: Uint8Array[] = [];
    for await (const answer of packetsIn(inTurn(recorded))) {
        answers.push(joined([eight(answer.length).subarray(4), answer]));
    }
    const session = await sessionWith(replayed(answers));
    assert.ok(session.extensions.has("posix-rename@openssh.com"));
    const { signal } = new AbortController();
    const remote = filesOf(session, { id: "recorded", folder: "", signal, behind: NOBODY });
    const all = await listed(remote.list("/srv"));
    const modified = new Date("2026-02-03T10:20:30Z");
    const text = "/srv/GrÃ¶Ã\x9fe ç\x8c«ð\x9f\x90\x88.txt";
    assert.deepEqual(all, [
        { name: "docs", path: "/srv/docs", isFolder: true, isLink: false, size: undefined, modified },
        { name: "empty", path: "/srv/empty", isFolder: false, isLink: false, size: 0, modified },
        { name: "Größe 猫🐈.txt", path: text, isFolder: false, isLink: false, size: 19, modified },
        { name: "to docs", path: "/srv/to docs", isFolder: true, isLink: true, size: undefined, modified },
    ]);
    assert.equal(await textOf(remote.read(all[2])), "Hello from a server");
});

const HABITS: Record<string, Habits> = {
    "one byte at a time": { partLength: 1 },
    "parts that end anywhere": { partLength: 7 },
    "the last answer first": { isBackwards: true },
    "fewer bytes than it was asked for": { mostRead: 1000 },
};

for (const [habit, habits] of Object.entries(HABITS)) {
    test(`Folders and files are read right from a server that gives ${habit}`, async () => {
        const bytes = manyBytes(100_000);
        const { remote } = await connect(madeSftp({ "a.bin": bytes, "b.txt": "b", "docs/": "", empty: "" }, habits));
        const all = await listed(remote.list("/home/me"));
        assert.deepEqual(
            all.map(({ name, size }) => [name, size]),
            [
                ["a.bin", 100_000],
                ["b.txt", 1],
                ["docs", undefined],
                ["empty", 0],
            ],
        );
        assert.deepEqual(await whole(remote.read(all[0])), bytes);
        assert.equal((await whole(remote.read(all[3]))).length, 0);
    });
}

test("A large file is asked for in many pieces at once, and closed at its end", async () => {
    const bytes = manyBytes(5_000_000);
    const server = madeSftp({ "a.bin": bytes });
    const { remote } = await connect(server);
    assert.deepEqual(await whole(remote.read(file("/home/me/a.bin", bytes.length))), bytes);
    assert.ok(server.asked.lastIndexOf("read /home/me/a.bin") > 64);
    assert.equal(server.asked.at(-1), "close /home/me/a.bin");
});

test("A file that has grown or shrunk since it was listed is read to its end", async () => {
    const bytes = manyBytes(200_000);
    const { remote } = await connect(madeSftp({ "a.bin": bytes }));
    for (const size of [undefined, 0, 1000, 199_999, 10_000_000]) {
        assert.deepEqual(await whole(remote.read(file("/home/me/a.bin", size))), bytes);
    }
});

test("When a file can't be read to its end, that isn't taken for its end", async () => {
    let left = 3;
    const refuses = (kind: number) => (kind === KIND.read && (left -= 1) < 0 ? 4 : undefined);
    const { remote } = await connect(madeSftp({ "a.bin": manyBytes(200_000) }, { refuses }));
    const reads = whole(remote.read(file("/home/me/a.bin", 200_000)));
    await assert.rejects(reads, /The server didn't do it, and doesn't say why/);
});

test("Of a file that somebody only looks at, no more than its beginning is asked for", async () => {
    const bytes = manyBytes(200_000);
    const server = madeSftp({ "a.bin": bytes });
    const { remote } = await connect(server);
    assert.deepEqual(await whole(remote.read(file("/home/me/a.bin", bytes.length), 70_000)), bytes.subarray(0, 70_000));
    assert.equal(server.asked.filter((what) => what.startsWith("read ")).length, 3);
});

test("A link is what it leads to, and one that leads nowhere a file", async () => {
    const links = { "to a": "/home/me/a.txt", "to docs": "/home/me/docs", "to nothing": "/gone" };
    const { remote } = await connect(madeSftp({ "a.txt": "12345", "docs/": "" }, {}, links));
    const all = (await listed(remote.list("/home/me"))).filter(({ isLink }) => isLink);
    assert.deepEqual(
        all.map(({ name, isFolder, size }) => [name, isFolder, size]),
        [
            ["to a", false, 5],
            ["to docs", true, undefined],
            ["to nothing", false, undefined],
        ],
    );
});

test("The type of a file is found in the line for people when the server says it nowhere else", async () => {
    for (const habits of [{ hidesModes: true }, { hidesTypes: true }]) {
        const { remote } = await connect(madeSftp({ "a.txt": "a", "docs/": "" }, habits, { "to a": "/home/me/a.txt" }));
        const all = await listed(remote.list("/home/me"));
        assert.deepEqual(
            all.map(({ name, isFolder, isLink }) => [name, isFolder, isLink]),
            [
                ["a.txt", false, false],
                ["docs", true, false],
                ["to a", false, true],
            ],
        );
    }
});

test("A file with a name in an old encoding can be read, renamed and removed", async () => {
    const server = madeSftp({ "gr\xfcn.txt": "green", "red.txt": "red" });
    const { remote } = await connect(server);
    const [old, red] = await listed(remote.list("/home/me"));
    assert.equal(old.name, "gr\ufffdn.txt");
    assert.equal(await textOf(remote.read(old)), "green");
    await remote.rename(red, "grün.txt", NOBODY);
    assert.ok(server.nodes.has("/home/me/gr\xc3\xbcn.txt"));
    await remote.remove(old);
    assert.ok(!server.nodes.has("/home/me/gr\xfcn.txt"));
});

test("The way begins at the first folder and ends where the person wants to begin", async () => {
    const ways = {
        "": "/home/me",
        "~": "/home/me",
        "~/docs": "/home/me/docs",
        docs: "/home/me/docs",
        "/home": "/home",
    };
    for (const [folder, path] of Object.entries(ways)) {
        const { remote } = await connect(madeSftp({ "docs/": "" }), folder);
        const parts = path.slice(1).split("/");
        assert.deepEqual(await remote.start(), [
            { name: "/", path: "/" },
            ...parts.map((name, at) => ({ name, path: `/${parts.slice(0, at + 1).join("/")}` })),
        ]);
    }
    const { remote } = await connect(madeSftp({}), "gone");
    await assert.rejects(remote.start(), /There is no such file or folder on the server/);
});

test("A link to a folder is removed, and never what is in that folder", async () => {
    const server = madeSftp({ "docs/a.txt": "a" }, {}, { "to docs": "/home/me/docs" });
    const { remote } = await connect(server);
    const link = (await listed(remote.list("/home/me"))).find(({ isLink }) => isLink);
    assert.ok(link);
    await remote.remove(link);
    assert.equal(server.asked.at(-1), "remove /home/me/to docs");
    assert.ok(server.nodes.has("/home/me/docs/a.txt"));
});

test("When the server hangs up, everybody who waits hears of it, and nobody is asked any more", async () => {
    const server = madeSftp({ "a.txt": "a" }, { refuses: () => (server.hangsUp(), 4) });
    const { remote, session } = await connect(server);
    const asks = await Promise.allSettled([listed(remote.list("/home/me")), remote.start()]);
    assert.ok(asks.every(({ status }) => status === "rejected"));
    await until(() => !session.isOpen());
    await assert.rejects(remote.start(), /The server has hung up/);
});

test("What the server refuses is said in plain words, or in its own", async () => {
    const reasons: Record<number, RegExp> = {
        2: /There is no such file or folder on the server/,
        3: /The server doesn't allow you to do that/,
        4: /The server didn't do it, and doesn't say why/,
        8: /This server can't do that/,
    };
    const make = async (code: number, words?: string) =>
        (await connect(madeSftp({}, { refuses: () => code, words }))).remote.makeFolder("/home/me/x");
    for (const [code, reason] of Object.entries(reasons)) await assert.rejects(make(Number(code)), reason);
    await assert.rejects(make(4, "Failure"), /The server didn't do it, and doesn't say why/);
    await assert.rejects(make(4, "Quota is used up"), /The server didn't do it: Quota is used up/);
});

/** A server that says only this, and then hangs up. */
const saying = (...parts: Uint8Array<ArrayBuffer>[]): Carrier => ({ heard: inTurn(...parts), says() {}, end() {} });

test("What isn't SFTP is named: a greeting in .bashrc, another protocol, nothing at all", async () => {
    await assert.rejects(
        sessionWith(saying(bytesOf("Welcome to web01!\r\nLast login: today\r\n"))),
        /The server writes “Welcome to web01!” where it should speak SFTP. Often a command in its .bashrc does that/,
    );
    await assert.rejects(sessionWith(saying(Uint8Array.of(0, 0, 0, 1, 101))), /The server doesn't speak SFTP/);
    await assert.rejects(sessionWith(saying()), /The server doesn't speak SFTP/);
});

test("When an answer is broken, nobody waits for it any longer", async () => {
    const session = await sessionWith(replayed([packet(KIND.version, 3), packet(KIND.status, 1)]));
    await assert.rejects(session.ask(null, KIND.realPath), /The server's answer is broken/);
    assert.ok(!session.isOpen());
});

test("An answer that is shorter than it says is an error, and not read beyond its end", () => {
    assert.throws(() => readerOf(Uint8Array.of(0, 0, 0, 9, 65)).bytes(), /The server's answer is broken/);
    assert.throws(() => readerOf(Uint8Array.of(0, 0)).number(), /The server's answer is broken/);
});

test("Places beyond 4 GB are written in eight bytes", () => {
    assert.deepEqual([...eight(3 * 2 ** 32 + 258)], [0, 0, 0, 3, 0, 0, 1, 2]);
    const { size } = readerOf(joined([Uint8Array.of(0, 0, 0, 1), eight(5 * 2 ** 40 + 7)])).attributes();
    assert.equal(size, 5 * 2 ** 40 + 7);
});
