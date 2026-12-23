// The packages of plugins, and the zips that people send.

import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { test } from "node:test";
import { unzip, zipOf } from "../lib/zip.js";

const texts = (files) => Array.from(files, ([path, bytes]) => [path, bytes.toString()]);
const TWO = [
    ["b/ä.txt", Buffer.from("two".repeat(100))],
    ["a.txt", Buffer.from("one")],
];

test("a package has its files in one order, whatever they are given in", () => {
    const zip = zipOf(new Map(TWO));
    assert.deepEqual(zip, zipOf(new Map(TWO.toReversed())));
    assert.deepEqual(texts(unzip(zip)), [
        ["a.txt", "one"],
        ["b/ä.txt", "two".repeat(100)],
    ]);
    assert.deepEqual(unzip(zipOf(new Map())), new Map());
});

test("folders in a zip are passed over, and a comment at its end is none of ours", () => {
    const zip = zipOf(new Map([...TWO, ["b/", Buffer.alloc(0)]]));
    assert.deepEqual([...unzip(zip).keys()], ["a.txt", "b/ä.txt"]);
    const said = Buffer.from("made by hand");
    const withComment = Buffer.concat([zip, said]);
    withComment.writeUInt16LE(said.length, zip.length - 2);
    assert.equal(unzip(withComment).size, 2);
});

test("older programs of Windows wrote their own kind of slash", () => {
    assert.deepEqual([...unzip(zipOf(new Map([["one\\two.txt", Buffer.from("2")]]))).keys()], ["one/two.txt"]);
});

test("a file can't be put outside of the folder that a zip is unpacked into", () => {
    for (const path of ["../a.txt", "one/../../a.txt", "/a.txt", "C:/a.txt", "one//a.txt", "./a.txt", "a\u0000.txt"]) {
        assert.throws(() => unzip(zipOf(new Map([[path, Buffer.from("1")]]))), /is no name for a file in it/, path);
    }
});

test("a zip that isn't as it should be is none", () => {
    const zip = zipOf(new Map(TWO));
    assert.throws(() => unzip(Buffer.from("a text")), /it is no zip/);
    assert.throws(() => unzip(Buffer.alloc(0)), /it is no zip/);
    assert.throws(() => unzip(zip.subarray(0, -30)), /not all of it is there/);

    /** The zip after `change`, which gets where its first entry is, and where the list says so. */
    const changed = (change) => {
        const bytes = Buffer.from(zip);
        change(bytes, 0, bytes.readUInt32LE(bytes.length - 6));
        return () => unzip(bytes);
    };
    assert.throws(
        changed((bytes, entry) => bytes.fill(0xff, entry + 35, entry + 38)),
        /a\.txt is broken in it/,
    );
    assert.throws(
        changed((bytes, _, list) => bytes.writeUInt32LE(1, list + 16)),
        /a\.txt is broken in it/,
    );
    assert.throws(
        changed((bytes, _, list) => bytes.writeUInt16LE(1, list + 8)),
        /it has a password/,
    );
    assert.throws(
        changed((bytes, _, list) => bytes.writeUInt16LE(12, list + 10)),
        /packed in a way that isn't known/,
    );
    assert.throws(
        changed((bytes, _, list) => bytes.writeUInt32LE(2 ** 31, list + 24)),
        /too large once it is unpacked/,
    );
    assert.throws(
        changed((bytes, _, list) => bytes.writeUInt32LE(2 ** 31, list + 42)),
        /a\.txt is broken in it/,
    );
    assert.throws(
        changed((bytes, _, list) => bytes.writeUInt32LE(0, list)),
        /its list of files is broken/,
    );
});

test("a file that says it is small and isn't is not unpacked", () => {
    const zip = zipOf(new Map([["a.txt", Buffer.alloc(1 << 20)]]));
    zip.writeUInt32LE(10, zip.readUInt32LE(zip.length - 6) + 24);
    assert.throws(() => unzip(zip), /a\.txt is broken in it/);
});
