// Tests what the servers and the pages share: names, bytes, and several things at once.

import assert from "node:assert/strict";
import { test } from "node:test";
import { inPieces } from "../bytes.ts";
import { md5 } from "../dav/md5.ts";
import { freeName, namesOf, windowsName } from "../names.ts";
import { inParallel, once, queue, stoppable } from "../parallel.ts";
import { reasonOf } from "../reasons.ts";
import { work } from "../transfer/work.ts";
import { say } from "../words.ts";
import { childrenOf, readXml, textAt } from "../xml.ts";
import { bytesOf, inTurn, manyBytes } from "./made.ts";

test("A name from a server never leads out of the folder, and is one that Windows takes", () => {
    const all = {
        "../../secret.txt": ".._.._secret.txt",
        "..": "._",
        ".": "_",
        "a\\b": "a_b",
        "C:evil": "C_evil",
        "what? <1>.txt": "what_ _1_.txt",
        "end. ": "end._",
        "nul.txt": "_nul.txt",
        COM1: "_COM1",
        "con sole": "con sole",
        "tab\there": "tab_here",
        ".bashrc": ".bashrc",
        "猫🐈.txt": "猫🐈.txt",
    };
    for (const [name, here] of Object.entries(all)) assert.equal(windowsName(name), here);
});

test("A name that is taken gets a number before its type, whatever its capitals", () => {
    const taken = namesOf([{ name: "Cat.JPG" }, { name: "cat (2).jpg" }, { name: "docs.old" }, { name: ".env" }]);
    assert.equal(freeName({ name: "cat.jpg", isFolder: false }, taken), "cat (3).jpg");
    assert.equal(freeName({ name: "docs.old", isFolder: true }, taken), "docs.old (2)");
    assert.equal(freeName({ name: ".env", isFolder: false }, taken), ".env (2)");
    assert.equal(freeName({ name: "dog.jpg", isFolder: false }, taken), "dog.jpg");
});

test("Letters that are written in one sign or in two are one name", () => {
    assert.ok(namesOf([{ name: "gru\u0308n" }]).has("GR\u00dcN"));
});

test("Parts of any size become pieces of one size, and only the last is shorter", async () => {
    const bytes = manyBytes(1000);
    for (const size of [1, 7, 64, 100, 999, 1000, 3000]) {
        const parts = Array.from({ length: Math.ceil(1000 / size) }, (_, at) =>
            bytes.subarray(at * size, (at + 1) * size),
        );
        const pieces = await Array.fromAsync(inPieces(inTurn(new Uint8Array(), ...parts), 300));
        assert.deepEqual(
            pieces.map(({ at, piece }) => [at, piece.length]),
            [
                [0, 300],
                [300, 300],
                [600, 300],
                [900, 100],
            ],
        );
        for (const { at, piece } of pieces) assert.deepEqual(piece, bytes.slice(at, at + 300));
    }
    assert.deepEqual(await Array.fromAsync(inPieces(inTurn(), 300)), []);
});

test("MD5 gives what RFC 1321 has in its examples", () => {
    const hashes = {
        "": "d41d8cd98f00b204e9800998ecf8427e",
        a: "0cc175b9c0f1b6a831c399e269772661",
        abc: "900150983cd24fb0d6963f7d28e17f72",
        "message digest": "f96b697d7cb7938d525a2f31aaf161d0",
        ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789: "d174ab98d277d9f5a5611c2c9f419d9f",
        ["1234567890".repeat(8)]: "57edf4a22be3c955ac49da2e2107b67a",
    };
    for (const [text, hash] of Object.entries(hashes)) assert.equal(md5(bytesOf(text)), hash);
});

test("So many things go on at once, and no more", async () => {
    let now = 0;
    let most = 0;
    const done: number[] = [];
    await inParallel(Array(20).keys(), 4, async (one) => {
        most = Math.max(most, (now += 1));
        await new Promise((resume) => setTimeout(resume, 1));
        now -= 1;
        done.push(one);
    });
    assert.equal(most, 4);
    assert.equal(done.length, 20);
});

test("When one of several things fails, no other is begun, and those under way end first", async () => {
    const begun: number[] = [];
    const ended: number[] = [];
    const work = inParallel(Array(20).keys(), 4, async (one) => {
        begun.push(one);
        await new Promise((resume) => setTimeout(resume, one === 1 ? 1 : 10));
        if (one === 1) throw new Error("The second one failed");
        ended.push(one);
    });
    await assert.rejects(work, /The second one failed/);
    assert.deepEqual(
        [begun, ended],
        [
            [0, 1, 2, 3],
            [0, 2, 3],
        ],
    );
});

test("What is made once is made again after a failure", async () => {
    let tries = 0;
    const make = once(async () => {
        tries += 1;
        if (tries === 1) throw new Error("Not yet");
        return tries;
    });
    await Promise.all([assert.rejects(make(), /Not yet/), assert.rejects(make(), /Not yet/)]);
    assert.deepEqual(await Promise.all([make(), make(), make()]), [2, 2, 2]);
});

test("Nobody waits any longer for something that never ends once it is stopped", async () => {
    const { signal } = new AbortController();
    assert.equal(await stoppable(Promise.resolve(7), signal), 7);
    const stop = new AbortController();
    const waits = stoppable(new Promise(() => {}), stop.signal);
    stop.abort(new Error("Stopped"));
    await assert.rejects(waits, /Stopped/);
    await assert.rejects(stoppable(new Promise(() => {}), stop.signal), /Stopped/);
});

test("Whoever waits gets all that was added meanwhile, and then the end", async () => {
    const numbers = queue<number>();
    [1, 2].forEach(numbers.add);
    const waits = numbers.waits()[Symbol.asyncIterator]();
    assert.deepEqual((await waits.next()).value, [1, 2]);
    const next = waits.next();
    numbers.add(3);
    assert.deepEqual((await next).value, [3]);
    numbers.add(4);
    numbers.end();
    assert.deepEqual((await waits.next()).value, [4]);
    assert.ok((await waits.next()).done);
});

test("XML is read with its entities, its texts as they are, and names without their prefixes", () => {
    const text = `\ufeff<?xml version="1.0"?>
        <!-- a > b --><D:a xmlns:D="DAV:" b='1 > 0'><D:c>&lt;&#65;&#x1F408;&amp;amp;</D:c><e><![CDATA[<&]]></e><D:c/></D:a >\r\n`;
    const root = readXml(text);
    assert.equal(root.name, "a");
    assert.deepEqual(
        childrenOf(root, "c").map((child) => child.text),
        ["<A\u{1f408}&amp;", ""],
    );
    assert.equal(textAt(root, "e"), "<&");
    assert.equal(textAt(root, "e", "gone"), "");
});

test("What isn't XML from one end to the other is refused", () => {
    const broken = {
        nothing: "",
        "a text": "Hello",
        "no end": "<a><b></b>",
        "another end": "<a><b></a></b>",
        "two at once": "<a/><b/>",
        "a text around it": "<a/>b",
        "a page": "<!DOCTYPE html><html><br></html>",
        "an entity of its own": '<!DOCTYPE a [<!ENTITY b "c">]><a>&b;</a>',
        "an entity that nobody knows": "<a>&nbsp;</a>",
        "a lone &": "<a>b & c</a>",
        "an attribute without quotes": "<a b=c></a>",
        "a letter that there isn't": "<a>&#x110000;</a>",
        "a cut end": "<a>b</a",
    };
    for (const [what, text] of Object.entries(broken)) assert.throws(() => readXml(text), /can't be read/, what);
});

test("How far a transfer is counts each byte once, and what has failed as over", async () => {
    const job = (name: string, does: (sent: (count: number) => Promise<void>) => Promise<void>) => ({
        name,
        isFolder: false,
        size: 1000,
        does: (_: unknown, sent: (count: number) => Promise<void>) => does(sent),
    });
    const fails = async (sent: (count: number) => Promise<void>) => {
        await sent(400);
        throw new Error("It is in use");
    };
    const isLast = async (sent: (count: number) => Promise<void>) => {
        await new Promise((done) => setTimeout(done, 120));
        await sent(500);
    };
    const jobs = [...["a", "b", "c", "d"].map((name) => job(name, fails)), job("e", isLast)];
    const told: unknown[] = [];
    await work(jobs, Object.create(null), async (...far) => void told.push(far));
    assert.deepEqual(told, [
        [400, 5000, "400 B of 4.9 KB: a"],
        [4500, 5000, "4.4 KB of 4.9 KB: e"],
    ]);
});

test("A fault in the code isn't told as a reason why a file couldn't be sent", () => {
    assert.equal(reasonOf(new Error("The disk is full")), "The disk is full");
    for (const error of [new TypeError("x is undefined"), new DOMException("Stopped", "AbortError")]) {
        assert.throws(() => reasonOf(error), error);
    }
});

test("One file is a file, and two are files", () => {
    assert.equal(say("{n} files are in “{folder}”", { n: 1, folder: "docs" }), "1 file is in “docs”");
    assert.equal(say("{n} files are in “{folder}”", { n: 2, folder: "docs" }), "2 files are in “docs”");
});
