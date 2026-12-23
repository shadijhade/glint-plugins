// The packages of plugins. They are written with their files in the order of their names and without a date, so that
// the same files make the same package. What people send is read with care: it can come from anywhere.

import { Buffer } from "node:buffer";
import { crc32, deflateRawSync, inflateRawSync } from "node:zlib";

const UTF8 = 0x0800;
const ENCRYPTED = 0x0001;
const [STORED, DEFLATED] = [0, 8];
/** 1980-01-01, the first day that a zip knows. */
const NO_DATE = 0x0021;

/** What a zip that people send can have in it at most. A plugin has room for much less. */
const MOST_FILES = 2_000;
const LARGEST = 64 * 1024 * 1024;

/** The zip with `files`, a `Map` of their paths and bytes. */
export function zipOf(files) {
    const parts = [];
    const listed = [];
    let at = 0;
    for (const [path, bytes] of [...files].sort(([a], [b]) => (a < b ? -1 : 1))) {
        const name = Buffer.from(path, "utf8");
        const packed = deflateRawSync(bytes, { level: 9 });
        const about = Buffer.alloc(26);
        about.writeUInt16LE(20, 0); // The version of zip that is needed: 2.0.
        about.writeUInt16LE(UTF8, 2);
        about.writeUInt16LE(DEFLATED, 4);
        about.writeUInt16LE(0, 6);
        about.writeUInt16LE(NO_DATE, 8);
        about.writeUInt32LE(crc32(bytes), 10);
        about.writeUInt32LE(packed.length, 14);
        about.writeUInt32LE(bytes.length, 18);
        about.writeUInt16LE(name.length, 22);
        const entry = Buffer.concat([Buffer.from("PK\x03\x04", "latin1"), about, name, packed]);
        const place = Buffer.alloc(14);
        place.writeUInt32LE(at, 10);
        listed.push(Buffer.concat([Buffer.from("PK\x01\x02\x14\x00", "latin1"), about, place, name]));
        parts.push(entry);
        at += entry.length;
    }
    const list = Buffer.concat(listed);
    const end = Buffer.alloc(22);
    end.write("PK\x05\x06", 0, "latin1");
    end.writeUInt16LE(listed.length, 8);
    end.writeUInt16LE(listed.length, 10);
    end.writeUInt32LE(list.length, 12);
    end.writeUInt32LE(at, 16);
    return Buffer.concat([...parts, list, end]);
}

/** The files in `zip` by their paths, with `/`. The message of an error says what is wrong with it. */
export function unzip(zip) {
    const end = endOf(zip);
    if (end === undefined) throw new Error("it is no zip, or not all of it is there");
    const count = zip.readUInt16LE(end + 10);
    if (count > MOST_FILES) throw new Error(`it has ${count} files in it`);
    const files = new Map();
    let left = LARGEST;
    let at = zip.readUInt32LE(end + 16);
    for (let entry = 0; entry < count; entry++) {
        const { path, next, ...packed } = entryAt(zip, at);
        at = next;
        if (path.endsWith("/")) continue;
        if (!isPlain(path)) throw new Error(`${JSON.stringify(path)} is no name for a file in it`);
        if (files.has(path)) throw new Error(`it has ${path} twice`);
        left -= packed.size;
        if (left < 0) throw new Error("it is too large once it is unpacked");
        files.set(path, bytesOf(zip, path, packed));
    }
    return files;
}

/** Where the last part of `zip` begins, which says where its list is. A comment can come after it. */
function endOf(zip) {
    const from = Math.max(0, zip.length - 22 - 0xffff);
    for (let at = zip.length - 22; at >= from; at--) {
        if (zip.readUInt32LE(at) === 0x06054b50 && at + 22 + zip.readUInt16LE(at + 20) === zip.length) return at;
    }
    return undefined;
}

/** What the list says of the file whose entry is at `at`. */
function entryAt(zip, at) {
    if (at + 46 > zip.length || zip.readUInt32LE(at) !== 0x02014b50) throw new Error("its list of files is broken");
    const [flags, method] = [zip.readUInt16LE(at + 8), zip.readUInt16LE(at + 10)];
    const [sum, packed, size] = [16, 20, 24].map((place) => zip.readUInt32LE(at + place));
    const [name, extra, comment] = [28, 30, 32].map((place) => zip.readUInt16LE(at + place));
    // Older programs of Windows wrote `\`.
    const path = zip.toString("utf8", at + 46, at + 46 + name).replaceAll("\\", "/");
    const next = at + 46 + name + extra + comment;
    return { path, next, flags, method, sum, packed, size, begins: zip.readUInt32LE(at + 42) };
}

/** Whether a file of this name stays in the folder that it is unpacked into, on every system. */
function isPlain(path) {
    const isName = (name) => name !== "" && name !== "." && name !== ".." && !/[\p{C}:]/u.test(name);
    return path.split("/").every(isName);
}

function bytesOf(zip, path, { flags, method, sum, packed, size, begins }) {
    const isThere = begins + 30 <= zip.length && zip.readUInt32LE(begins) === 0x04034b50;
    if (!isThere) throw new Error(`${path} is broken in it`);
    if (flags & ENCRYPTED) throw new Error("it has a password");
    const from = begins + 30 + zip.readUInt16LE(begins + 26) + zip.readUInt16LE(begins + 28);
    const bytes = unpacked(zip.subarray(from, from + packed), method, size);
    if (bytes?.length !== size || crc32(bytes) !== sum) throw new Error(`${path} is broken in it`);
    return bytes;
}

function unpacked(packed, method, size) {
    if (method === STORED) return Buffer.from(packed);
    if (method !== DEFLATED) {
        throw new Error("it is packed in a way that isn't known here. Zip its folder with Windows");
    }
    try {
        return inflateRawSync(packed, { maxOutputLength: size + 1 });
    } catch {
        return undefined;
    }
}
