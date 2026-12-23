// Tests what is sent to a server by SFTP, and what is left there when that ends early.

import assert from "node:assert/strict";
import { test } from "node:test";
import { startGlint } from "glint/test";
import manifest from "../plugin.json" with { type: "json" };
import plugin from "../main.ts";
import { filesOf } from "../sftp/files.ts";
import { KIND } from "../sftp/packets.ts";
import { uploads } from "../transfer/upload.ts";
import { work } from "../transfer/work.ts";
import { connect, madeSftp } from "./made-sftp.ts";
import { manyBytes, until } from "./made.ts";

/** Files on this PC that can be sent. */
async function localFiles(files: Record<string, string | Uint8Array>) {
    const modified = new Date("2026-01-02T03:04:05Z");
    const all = Object.entries(files).map(([name, data]) => [`C:\\Mine\\${name}`, { data, modified }]);
    const glint = await startGlint({ plugin, manifest, files: Object.fromEntries(all) });
    const local = (name: string) => glint.item(`C:\\Mine\\${name}`);
    /** What the plugin has noted of what it left on the server. */
    const noted = () => (glint.stored.get("left on sftp") ?? []) as string[];
    return { local, noted };
}

const NOBODY = async () => {};

test("Whole folders go to a server, those with nothing in them too", async () => {
    const data = manyBytes(3_000_000);
    const files = { "C:\\docs\\a.bin": { data }, "C:\\docs\\deep\\b.txt": "b", "C:\\docs\\none": null };
    const docs = (await startGlint({ plugin, manifest, files })).item("C:\\docs");
    const server = madeSftp({});
    const { remote } = await connect(server);
    const { jobs } = await uploads(remote, [docs], "/home/me", "both", NOBODY);
    let told = 0;
    await work(jobs, remote, async () => void (told += 1));
    assert.ok(told < 50, "It isn't told of each piece");
    assert.deepEqual(server.nodes.get("/home/me/docs/a.bin")?.bytes, data);
    assert.deepEqual([...server.nodes.keys()].slice(3).sort(), [
        "/home/me/docs",
        "/home/me/docs/a.bin",
        "/home/me/docs/deep",
        "/home/me/docs/deep/b.txt",
        "/home/me/docs/none",
    ]);
});

test("A file gets its name only when it is whole, with the date it has here", async () => {
    const bytes = manyBytes(3_000_000);
    const { noted, local } = await localFiles({ "a.bin": bytes });
    const server = madeSftp({});
    const { remote } = await connect(server);
    let sent = 0;
    await remote.write("/home/me/ä.bin", await local("a.bin"), async (count) => void (sent += count), true);
    assert.equal(sent, bytes.length);
    const node = server.nodes.get("/home/me/ä.bin");
    assert.deepEqual(node?.bytes, bytes);
    assert.equal(node?.modified, Date.parse("2026-01-02T03:04:05Z") / 1000);
    const [, part] = /^open (.*)/.exec(server.asked[1]) ?? [];
    assert.match(part, /^\/home\/me\/\.glint-[\da-f]{8}\.part$/);
    assert.deepEqual(server.asked.slice(-3), [`close ${part}`, `setAttributes ${part}`, `rename ${part}`]);
    assert.deepEqual(noted(), []);
});

for (const [server, extensions] of Object.entries({
    "that can rename over a file": ["posix-rename@openssh.com"],
    "that can't rename over a file": [],
})) {
    test(`On a server ${server}, a file is replaced and keeps who may read it`, async () => {
        const { local } = await localFiles({ "a.txt": "new" });
        const made = madeSftp({ "a.txt": "old" }, { extensions });
        Object.assign(made.nodes.get("/home/me/a.txt") ?? {}, { mode: 0o100600 });
        const { remote } = await connect(made);
        await remote.write("/home/me/a.txt", await local("a.txt"), NOBODY, false);
        const { mode, bytes } = made.nodes.get("/home/me/a.txt") ?? {};
        assert.deepEqual([mode, new TextDecoder().decode(bytes)], [0o100600, "new"]);
        assert.deepEqual([...made.nodes.keys()], ["", "/home", "/home/me", "/home/me/a.txt"]);
    });
}

test("When a new file can't take the place of the old one, that is there as before", async () => {
    const { local } = await localFiles({ "a.txt": "new" });
    // The account may make files and remove them, and not give them other names.
    const server = madeSftp({ "a.txt": "old" }, { refuses: (kind) => (kind === KIND.rename ? 3 : undefined) });
    const { remote } = await connect(server);
    const writes = remote.write("/home/me/a.txt", await local("a.txt"), NOBODY, false);
    await assert.rejects(writes, /The server doesn't allow you to do that/);
    await until(() => server.nodes.size === 4);
    assert.equal(new TextDecoder().decode(server.nodes.get("/home/me/a.txt")?.bytes), "old");
});

test("When the new file can't come after the old one was moved out of its way, that comes back", async () => {
    const { local } = await localFiles({ "a.txt": "new" });
    const refuses = (kind: number, path: string) => (kind === KIND.rename && path.endsWith(".part") ? 4 : undefined);
    const server = madeSftp({ "a.txt": "old" }, { refuses });
    const { remote } = await connect(server);
    const writes = remote.write("/home/me/a.txt", await local("a.txt"), NOBODY, false);
    await assert.rejects(writes, /The server didn't do it, and doesn't say why/);
    await until(() => server.nodes.size === 4);
    assert.equal(new TextDecoder().decode(server.nodes.get("/home/me/a.txt")?.bytes), "old");
});

test("When neither of the two files can come there, the person reads what the old one is called", async () => {
    const { local } = await localFiles({ "a.txt": "new" });
    // Somebody else has put a file there in just that moment.
    const refuses = (kind: number, path: string) => (kind === KIND.rename && !path.endsWith("a.txt") ? 4 : undefined);
    const server = madeSftp({ "a.txt": "old" }, { refuses });
    const { remote } = await connect(server);
    const writes = remote.write("/home/me/a.txt", await local("a.txt"), NOBODY, false);
    await assert.rejects(writes, /The new file can't be put there\. The old one is called “\.glint-\w+\.old” now/);
    await until(() => server.nodes.size === 4);
    const [left] = [...server.nodes.keys()].slice(3);
    assert.match(left, /^\/home\/me\/\.glint-\w+\.old$/);
    assert.equal(new TextDecoder().decode(server.nodes.get(left)?.bytes), "old");
});

test("Whoever stops it while a file is replaced has the old one or the new one, and never none", async () => {
    const { local } = await localFiles({ "a.txt": "new" });
    // The new one is to come at once, the old one goes out of the way, and at last it is removed.
    const moments: [kind: number, path: RegExp, has: string][] = [
        [KIND.rename, /\.part$/, "old"],
        [KIND.rename, /a\.txt$/, "new"],
        [KIND.remove, /a\.txt$|\.old$/, "new"],
    ];
    for (const [when, what, has] of moments) {
        let stops = () => {};
        const refuses = (kind: number, path: string) => void (kind === when && what.test(path) && stops());
        const server = madeSftp({ "a.txt": "old" }, { refuses });
        const { remote, stop } = await connect(server);
        stops = () => stop.abort(new DOMException("Stopped", "AbortError"));
        await Promise.allSettled([remote.write("/home/me/a.txt", await local("a.txt"), NOBODY, false)]);
        await until(() => server.nodes.size === 4);
        assert.ok(stop.signal.aborted);
        assert.equal(new TextDecoder().decode(server.nodes.get("/home/me/a.txt")?.bytes), has);
    }
});

test("When the page is closed or the server is gone while a file is replaced, one of the two is there", async () => {
    const { local } = await localFiles({ "a.txt": "new" });
    for (const [what, has] of Object.entries({ "/home/me/a.txt": "new", ".old": "new" })) {
        const breaks = (kind: number, path: string) => {
            if ((kind === KIND.rename || kind === KIND.remove) && path.endsWith(what)) server.hangsUp();
            return undefined;
        };
        const server = madeSftp({ "a.txt": "old" }, { refuses: breaks });
        const { remote } = await connect(server);
        const writes = remote.write("/home/me/a.txt", await local("a.txt"), NOBODY, false);
        await assert.rejects(writes, /The server has hung up/);
        assert.equal(new TextDecoder().decode(server.nodes.get("/home/me/a.txt")?.bytes), has);
    }
});

test("When the old file can't be removed, the person reads what it is called now", async () => {
    const { local } = await localFiles({ "a.txt": "new" });
    const server = madeSftp({ "a.txt": "old" }, { refuses: (kind) => (kind === KIND.remove ? 3 : undefined) });
    const { remote } = await connect(server);
    const writes = remote.write("/home/me/a.txt", await local("a.txt"), NOBODY, false);
    await assert.rejects(
        writes,
        /The new file is there\. The old one can't be removed, and is called “\.glint-\w+\.old” now/,
    );
    const texts = [...server.nodes.values()].flatMap(({ bytes }) => (bytes ? new TextDecoder().decode(bytes) : []));
    assert.deepEqual(texts.sort(), ["new", "old"]);
});

test("A file that somebody else has put there in the meantime stays", async () => {
    const { local } = await localFiles({ "a.txt": "new" });
    const server = madeSftp({ "a.txt": "theirs" });
    const { remote } = await connect(server);
    const writes = remote.write("/home/me/a.txt", await local("a.txt"), NOBODY, true);
    await assert.rejects(writes, /There is something with this name already/);
    assert.deepEqual(new TextDecoder().decode(server.nodes.get("/home/me/a.txt")?.bytes), "theirs");
    await until(() => server.nodes.size === 4);
});

test("When the disk of the server is full, nothing is left of the file", async () => {
    const { local } = await localFiles({ "a.bin": manyBytes(3_000_000) });
    const server = madeSftp({}, { refuses: (kind) => (kind === KIND.write ? 4 : undefined) });
    const { remote } = await connect(server);
    const writes = remote.write("/home/me/a.bin", await local("a.bin"), NOBODY, true);
    await assert.rejects(writes, /The server didn't do it, and doesn't say why/);
    await until(() => server.nodes.size === 3);
});

test("A server that sets no dates gets the file all the same", async () => {
    const { local } = await localFiles({ "a.txt": "a" });
    const server = madeSftp({}, { refuses: (kind) => (kind === KIND.setAttributes ? 3 : undefined) });
    const { remote } = await connect(server);
    await remote.write("/home/me/a.txt", await local("a.txt"), NOBODY, true);
    assert.ok(server.nodes.has("/home/me/a.txt"));
});

test("Once the person stops it, nobody waits any more, and half of a file is removed", async () => {
    const { noted, local } = await localFiles({ "a.bin": manyBytes(10_000_000) });
    const server = madeSftp({});
    const { remote, stop } = await connect(server);
    const reason = new DOMException("Stopped", "AbortError");
    const writes = remote.write(
        "/home/me/a.bin",
        await local("a.bin"),
        async () => {
            assert.equal(noted().length, 1);
            stop.abort(reason);
        },
        true,
    );
    await assert.rejects(writes, reason);
    await until(() => server.nodes.size === 3 && !noted().length);
    assert.ok(server.asked.some((what) => /^close .*\.part$/.test(what)));
});

test("What is still being sent isn't taken for what was left there, even by another page", async () => {
    const files = { "a.bin": manyBytes(5_000_000), "b.bin": manyBytes(5_000_000) };
    const { noted, local } = await localFiles(files);
    const server = madeSftp({});
    const { remote, session, stop } = await connect(server);
    const another = filesOf(session, { id: "sftp", folder: "", signal: stop.signal, behind: NOBODY });
    let most = 0;
    const sent = async () => {
        most = Math.max(most, noted().length);
        await another.sweep?.();
    };
    const send = async (name: string) => remote.write(`/home/me/${name}`, await local(name), sent, true);
    await Promise.all(Object.keys(files).map(send));
    for (const [name, bytes] of Object.entries(files)) {
        assert.deepEqual(server.nodes.get(`/home/me/${name}`)?.bytes, bytes);
    }
    assert.deepEqual([most, noted()], [2, []]);
});

test("What was left there by a connection that broke off is removed the next time", async () => {
    const { noted, local } = await localFiles({ "a.bin": manyBytes(10_000_000) });
    const server = madeSftp({});
    const { remote, session } = await connect(server);
    const writes = remote.write("/home/me/a.bin", await local("a.bin"), async () => server.hangsUp(), true);
    await assert.rejects(writes, /The server has hung up/);
    assert.ok(!session.isOpen());
    const [left] = noted();
    assert.match(left, /\.part$/);
    const again = madeSftp({ [left.slice("/home/me/".length)]: "half of it", "b.txt": "b" });
    await (await connect(again)).remote.sweep?.();
    assert.deepEqual([...again.nodes.keys()].slice(3), ["/home/me/b.txt"]);
    assert.deepEqual(noted(), []);
});
