// Tests how a WebDAV server is asked and signed in to, and how its answers are read.

import assert from "node:assert/strict";
import { test } from "node:test";
import { startGlint } from "glint/test";
import manifest from "../plugin.json" with { type: "json" };
import plugin from "../main.ts";
import { davOf } from "../dav/dav.ts";
import { md5 } from "../dav/md5.ts";
import { signInFor } from "../dav/sign-in.ts";
import { hex } from "../bytes.ts";
import type { Entry } from "../remote.ts";
import { LISTS } from "./dav-lists.ts";
import { madeDav } from "./made-dav.ts";
import { bytesOf, names, open, openPlace, startWith } from "./made.ts";

const ADDRESS = "https://nas.example.com/";

/** A server that gives each request the same `answer`, and what it was asked for. */
async function serverWith(answer: (request: Request) => Response, user = "me", address = ADDRESS) {
    const asked: Request[] = [];
    const network = (request: Request) => {
        asked.push(request);
        return answer(request);
    };
    await startGlint({ plugin, manifest, servers: [address], network });
    const access = { kind: "webdav" as const, address, user };
    return { asked, remote: davOf(access, "secret", async (work) => void (await work())) };
}

const listed = async (all: AsyncIterable<Entry[]>) => (await Array.fromAsync(all)).flat();

const list = (text: string) => new Response(text, { status: 207 });

const NOBODY = async () => {};

for (const [server, text] of Object.entries(LISTS)) {
    test(`What is in a folder is read as ${server} writes it`, async () => {
        const { remote, asked } = await serverWith(() => list(text));
        const all = (await listed(remote.list("/"))).sort((one, other) => (one.name < other.name ? -1 : 1));
        const modified = new Date("2026-02-03T10:20:30Z");
        const [first] = all;
        assert.equal(decodeURIComponent(first.path), "/100% #1 & ü.txt");
        assert.deepEqual(all, [
            { name: "100% #1 & ü.txt", path: first.path, isFolder: false, size: 3, modified },
            { name: "docs", path: "/docs/", isFolder: true, size: undefined, modified },
            { name: "empty", path: "/empty", isFolder: false, size: 0, modified },
        ]);
        assert.equal(asked[0].method, "PROPFIND");
        assert.equal(asked[0].headers.get("depth"), "1");
    });
}

const responseFor = (address: string, properties = "") =>
    `<d:response><d:href>${address}</d:href><d:propstat><d:prop>${properties}</d:prop></d:propstat></d:response>`;
const listOf = (...all: string[]) => list(`<d:multistatus xmlns:d="DAV:">${all.join("")}</d:multistatus>`);

test("The folder itself isn't in its own list, however the server writes its address", async () => {
    const itself = ["/a%7Eb%20%c3%bc/", "/a~b%20%C3%BC", "https://nas.example.com/a~b ü/", " /a%7eb%20%C3%BC/ "];
    const { remote } = await serverWith(() => listOf(...itself.map((address) => responseFor(address))));
    assert.deepEqual(await listed(remote.list("/a~b%20%C3%BC/")), []);
});

test("An address that is only a name is one in the folder that was asked for", async () => {
    const { remote } = await serverWith(() => listOf(responseFor("./"), responseFor("a%20b.txt")));
    const [file, ...others] = await listed(remote.list("/docs/"));
    assert.equal(file.path, "/docs/a%20b.txt");
    assert.deepEqual(others, []);
});

test("A name whose letters aren't in UTF-8 can still be read, and the file asked for as the server has it", async () => {
    const { remote, asked } = await serverWith(({ method }) =>
        method === "PROPFIND" ? listOf(responseFor("/gr%FC%DFe.txt")) : new Response("hello"),
    );
    const [file] = await listed(remote.list("/"));
    assert.equal(file.name, "grüße.txt");
    await Array.fromAsync(remote.read(file));
    assert.equal(asked[1].url, `${ADDRESS}gr%FC%DFe.txt`);
});

test("A server that says neither size nor date of a file is taken as it is", async () => {
    const { remote } = await serverWith(() => listOf(responseFor("/a.txt", "<d:getlastmodified/>")));
    const file = { name: "a.txt", path: "/a.txt", isFolder: false, size: undefined, modified: undefined };
    assert.deepEqual(await listed(remote.list("/")), [file]);
});

test("What a server says of something in several parts belongs together", async () => {
    const part = (properties: string, status = "200 OK") =>
        `<d:propstat><d:prop>${properties}</d:prop><d:status>HTTP/1.1 ${status}</d:status></d:propstat>`;
    const noSize = part("<d:getcontentlength/>", "404 Not Found");
    const size = part("<d:getcontentlength>42</d:getcontentlength>");
    const date = part("<d:getlastmodified>Tue, 03 Feb 2026 10:20:30 GMT</d:getlastmodified>");
    const folder = part("<d:resourcetype><d:collection/></d:resourcetype>");
    const { remote } = await serverWith(() =>
        listOf(
            `<d:response><d:href>/docs</d:href>${noSize}${date}${folder}</d:response>`,
            `<d:response><d:href>/a.txt</d:href>${part("<d:resourcetype/>")}${size}${date}</d:response>`,
        ),
    );
    const modified = new Date("2026-02-03T10:20:30Z");
    assert.deepEqual(await listed(remote.list("/")), [
        { name: "docs", path: "/docs/", isFolder: true, size: undefined, modified },
        { name: "a.txt", path: "/a.txt", isFolder: false, size: 42, modified },
    ]);
});

test("Digest is computed as in the example of RFC 2069", async () => {
    const asked =
        'Digest realm="testrealm@host.com", nonce="dcd98b7102dd2f0e8b11d0f600bfb0c093", opaque="5ccc069c403ebaf9f0171e9517f40e41"';
    const authorization = await signInFor(asked, "Mufasa", "CircleOfLife")("GET", "/dir/index.html");
    // The example itself has a mistake in it. This is what its erratum says.
    assert.match(authorization, /response="1949323746fe6a43ef61f9606e7febea"/);
    assert.match(authorization, /opaque="5ccc069c403ebaf9f0171e9517f40e41"/);
    assert.ok(!/qop|nc=/.test(authorization));
});

test("Digest with SHA-256 is computed as RFC 7616 has it, and counts its requests", async () => {
    const asked = 'Digest realm="r", qop="auth, auth-int", algorithm=SHA-256, nonce="n"';
    const signIn = signInFor(asked, "me", "secret");
    const hash = async (text: string) => hex(new Uint8Array(await crypto.subtle.digest("SHA-256", bytesOf(text))));
    for (const nc of ["00000001", "00000002"]) {
        const authorization = await signIn("GET", "/a");
        const [, cnonce] = /cnonce="(\w+)"/.exec(authorization) ?? [];
        const [own, what] = await Promise.all([hash("me:r:secret"), hash("GET:/a")]);
        const response = await hash(`${own}:n:${nc}:${cnonce}:auth:${what}`);
        assert.equal(
            authorization,
            `Digest username="me", realm="r", nonce="n", uri="/a", response="${response}", algorithm=SHA-256, qop=auth, nc=${nc}, cnonce="${cnonce}"`,
        );
    }
});

test("Where a server takes both ways to sign in, the password isn't sent", async () => {
    for (const asked of [
        'Basic realm="a, b", Digest realm="r", nonce="n", qop="auth"',
        'Digest realm="r", nonce="n", qop="auth", Basic realm="r"',
        'Negotiate, NTLM, digest REALM = "r", nonce=n , Basic realm="r"',
    ]) {
        assert.match(await signInFor(asked, "me", "secret")("GET", "/"), /^Digest username="me", realm="r", nonce="n"/);
    }
});

test("A Digest with a hash that nobody has here is left for Basic", async () => {
    const asked = 'Digest realm="r", nonce="n", algorithm=SHA-512-256, Basic realm="r"';
    assert.equal(await signInFor(asked, "me", "pä:ss")("GET", "/"), `Basic ${btoa("me:pÃ¤:ss")}`);
});

test("A Digest that is also for what is sent along is left for another way to sign in", async () => {
    const asked = 'Digest realm="r", nonce="n", qop="auth-int"';
    assert.match(await signInFor(`${asked}, Basic realm="r"`, "me", "secret")("GET", "/"), /^Basic /);
    const another = 'Digest realm="r", nonce="n2", qop="auth-int , AUTH"';
    assert.match(await signInFor(`${asked}, ${another}`, "me", "secret")("GET", "/"), /nonce="n2".* qop=auth,/);
    assert.throws(() => signInFor(asked, "me", "x"), /wants a way to sign in that this plugin doesn't have/);
});

test("The name of what Digest signs in to can have quotes and any letters in it", async () => {
    // As it is meant, and as it stands in a header: that has bytes, and a `\` before some signs.
    for (const [realm, written] of [
        ['Bob"s \\ NAS', 'Bob\\"s \\\\ NAS'],
        ["Büro", "BÃ¼ro"],
        // A server that doesn't know this rule means what it writes.
        ["CORP\\NAS", "CORP\\NAS"],
    ]) {
        const asked = `Digest realm="${written}", nonce="n"`;
        const authorization = await signInFor(asked, "Jörg", "pä:ss")("GET", "/a");
        const [own, what] = [`Jörg:${realm}:pä:ss`, "GET:/a"].map((text) => md5(bytesOf(text)));
        const response = md5(bytesOf(`${own}:n:${what}`));
        assert.ok(authorization.includes(`, realm="${written}", nonce="n", uri="/a", response="${response}"`), realm);
    }
});

test("A name with other letters is written so that a header can have it", async () => {
    const asked = 'Digest realm="r", nonce="n"';
    assert.match(await signInFor(asked, "Jörg", "x")("GET", "/"), /^Digest username\*=UTF-8''J%C3%B6rg,/);
    assert.match(await signInFor(asked, 'a"b\\c', "x")("GET", "/"), /^Digest username="a\\"b\\\\c",/);
});

test("A server that wants another sign-in than those two is named so", () => {
    assert.throws(() => signInFor("Negotiate", "me", "x"), /wants a way to sign in that this plugin doesn't have/);
});

test("When what Digest signs with is over, the server is asked once more", async () => {
    let nonce = 1;
    const { remote, asked } = await serverWith(({ headers }) => {
        if (headers.get("authorization")?.includes(`nonce="${nonce}"`)) return listOf();
        return new Response("", {
            status: 401,
            headers: { "www-authenticate": `Digest realm="r", nonce="${nonce}", stale=true` },
        });
    });
    await listed(remote.list("/"));
    await listed(remote.list("/"));
    assert.equal(asked.length, 3);
    nonce = 2;
    await listed(remote.list("/"));
    assert.equal(asked.length, 5);
});

test("A wrong password is tried once and not again and again", async () => {
    const headers = { "www-authenticate": 'Basic realm="r"' };
    const { remote, asked } = await serverWith(() => new Response("", { status: 401, headers }));
    await assert.rejects(listed(remote.list("/")), /The server doesn't take this user and password/);
    assert.equal(asked.length, 2);
});

test("What a server doesn't do is said in plain words", async () => {
    const reasons: [Response, RegExp][] = [
        [new Response("", { status: 401 }), /The server doesn't take this user and password/],
        [new Response("", { status: 403 }), /The server doesn't allow you to do that/],
        [
            new Response("", { status: 404, headers: { location: "/" } }),
            /There is no such file or folder on the server/,
        ],
        [new Response("", { status: 405 }), /This address doesn't speak WebDAV/],
        [new Response("", { status: 423 }), /It is locked on the server, as somebody has it open/],
        [new Response("", { status: 500 }), /The server didn't do it. Its answer was 500/],
        [
            new Response("", { status: 301, headers: { location: "https://elsewhere.example.com/" } }),
            /The server sends you on to https:\/\/elsewhere\.example\.com\/. Try that address/,
        ],
        [new Response("<html>Hello</html>"), /This address doesn't speak WebDAV/],
        [list("<html><br></html>"), /The server's answer can't be read/],
        [list('<d:multistatus xmlns:d="DAV:"><d:response>'), /The server's answer can't be read/],
    ];
    for (const [answer, reason] of reasons) {
        const { remote } = await serverWith(() => answer);
        await assert.rejects(listed(remote.list("/")), reason);
    }
    const { remote } = await serverWith(() => new Response("", { status: 401 }), "");
    await assert.rejects(listed(remote.list("/")), /The server wants a user and a password/);
});

test("What keeps Glint from a server is said in its words, and who takes only https says less", async () => {
    const message = "nas.example.com can't be reached: Its certificate has expired.";
    const { remote } = await serverWith(() => {
        throw new Error(message);
    });
    await assert.rejects(listed(remote.list("/")), { message });
    const unsafe = async (status: number) =>
        (await serverWith(() => new Response("", { status }), "me", "http://nas.example.com:5006/")).remote;
    await assert.rejects(listed((await unsafe(400)).list("/")), /Maybe it takes only https there/);
    await assert.rejects(listed((await unsafe(500)).list("/")), /Its answer was 500/);
});

test("What a server hands on is said for what was asked for, too", async () => {
    const refusing = async (status: number) => (await serverWith(() => new Response(null, { status }))).remote;
    const file = { name: "a", path: "/a", isFolder: false };
    const rename = async (status: number) => (await refusing(status)).rename(file, "b", NOBODY);
    await assert.rejects(rename(412), /There is something with this name already/);
    await assert.rejects((await refusing(405)).makeFolder("/a/"), /There is something with this name already/);
    await assert.rejects((await refusing(409)).makeFolder("/a/b/"), /The folder that it goes into isn't there/);
    await assert.rejects((await refusing(207)).remove(file), /The server didn't remove all that is in it/);
    await assert.rejects(rename(207), /The server didn't rename all that is in it/);
    // It speaks WebDAV well, and only doesn't let anybody change something.
    await assert.rejects(rename(405), /This server can't do that/);
    await assert.rejects((await refusing(405)).remove(file), /This server can't do that/);
});

test("Something gets another name in its folder, and never over what is there", async () => {
    const { remote, asked } = await serverWith(() => new Response(null, { status: 201 }));
    await remote.rename({ name: "x", path: "/a%20b/x/", isFolder: true }, "ü #1", NOBODY);
    await remote.rename({ name: "y", path: "/y", isFolder: false }, "z", NOBODY);
    const said = asked.map(({ method, url, headers }) => [
        method,
        url.slice(ADDRESS.length),
        headers.get("destination")?.slice(ADDRESS.length),
        headers.get("overwrite"),
    ]);
    assert.deepEqual(said, [
        ["MOVE", "a%20b/x/", "a%20b/%C3%BC%20%231/", "F"],
        ["MOVE", "y", "z", "F"],
    ]);
});

test("When a file can't be read, that isn't taken for a fault of the server", async () => {
    const { remote, asked } = await serverWith(() => new Response(null, { status: 201 }));
    const inUse = new Error("a.txt: another program uses it");
    const file = Object.assign(Object.create(null), { bytes: () => Promise.reject(inUse) });
    await assert.rejects(remote.write("/a.txt", file, NOBODY, true), inUse);
    assert.equal(asked.length, 0);
});

test("Only the first bytes are kept when a server gives the whole file for a part of it", async () => {
    const { remote, asked } = await serverWith(() => new Response("0123456789"));
    const parts = await Array.fromAsync(remote.read({ name: "a", path: "/a", isFolder: false, size: 10 }, 4));
    assert.equal(new TextDecoder().decode(parts[0]), "0123");
    assert.equal(asked[0].headers.get("range"), "bytes=0-3");
});

test("With Digest, the pages work as with Basic", async () => {
    const server = madeDav({ "docs/a.txt": "a" }, "Digest");
    const page = await openPlace(await startWith(server));
    await open(page, "docs");
    assert.deepEqual(names(page), ["a.txt"]);
    assert.deepEqual(server.asked, ["PROPFIND /files/", "PROPFIND /files/", "PROPFIND /files/docs/"]);
});

test("A link is the address of the file, and the person hears that it needs a sign-in", async () => {
    const glint = await startWith(madeDav({ "a b.txt": "a" }));
    const page = await openPlace(glint);
    await page.tick(0);
    await page.press("Copy a link…");
    assert.deepEqual(glint.copied, ["https://cloud.example.com/files/a%20b.txt"]);
    assert.deepEqual(page.notices, ["The link is copied. Whoever opens it has to sign in"]);
});
