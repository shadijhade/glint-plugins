// Opens PDFs that are locked with an empty password. Anybody can read those: their author only wanted to forbid changes,
// or printing. Their texts and streams are locked all the same, those of each object with a key of its own.

import { isSame, joined, toBytes, type Bytes } from "./bytes.ts";
import { filtersOf } from "./filters.ts";
import { md5, rc4 } from "./md5.ts";
import { streamFrom, type Standing } from "./objects.ts";
import { PART } from "./source.ts";
import { dictIn, nameIn, numberIn, resolved, textIn, type Dict, type Stream } from "./values.ts";

/** Gives what opens the object with this number and of this generation. */
export type Lock = (number: number, generation: number) => Opener;

export interface Opener {
    text(locked: Bytes): Promise<Bytes>;
    stream(locked: Standing): Promise<Stream>;
}

/** What something is locked with. `undefined` is nothing. */
type Method = "RC4" | "AES" | undefined;

const METHODS: Record<string, Method> = { V2: "RC4", AESV2: "AES", AESV3: "AES" };

/** What fills up a password that has less than 32 bytes. */
const FILLER = Uint8Array.of(
    ...[0x28, 0xbf, 0x4e, 0x5e, 0x4e, 0x75, 0x8a, 0x41, 0x64, 0x00, 0x4e, 0x56, 0xff, 0xfa, 0x01, 0x08],
    ...[0x2e, 0x2e, 0x00, 0xb6, 0xd0, 0x68, 0x3e, 0x80, 0x2f, 0x0c, 0xa9, 0xfe, 0x64, 0x53, 0x69, 0x7a],
);

const EMPTY = new Uint8Array();

/**
 * What opens a PDF with `encrypt` in its trailer, and `id` as its own number. There is nothing if it needs a password,
 * or if it is locked in a way that is newer than those of PDF 2.0.
 */
export async function lockOf(encrypt: Dict, id: Bytes): Promise<Lock | undefined> {
    const version = (await numberIn(encrypt, "V")) ?? 0;
    if (version > 5) return undefined;
    const key = version === 5 ? await newKey(encrypt) : await oldKey(encrypt, version, id);
    if (!key) return undefined;

    async function methodNamed(name = "Identity"): Promise<Method> {
        if (version < 4) return "RC4";
        const filter = await dictIn(await dictIn(encrypt, "CF"), name);
        return METHODS[(await nameIn(filter, "CFM")) ?? ""];
    }
    const forTexts = await methodNamed(await nameIn(encrypt, "StrF"));
    const forStreams = await methodNamed(await nameIn(encrypt, "StmF"));
    const isAboutOpen = (await resolved(encrypt.get("EncryptMetadata"))) === false;

    async function methodFor(dict: Dict): Promise<Method> {
        const [first] = await filtersOf(dict);
        if (first?.name === "Crypt") return methodNamed(await nameIn(first.options, "Name"));
        return isAboutOpen && (await nameIn(dict, "Type")) === "Metadata" ? undefined : forStreams;
    }

    return (number, generation) => {
        const keyFor = (method: Method) => (version === 5 ? key : objectKey(key, number, generation, method));
        return {
            async text(locked) {
                if (forTexts === "AES") return aesText(await aesKey(keyFor("AES")), locked);
                return forTexts ? rc4(keyFor("RC4"))(locked) : locked;
            },
            async stream(locked) {
                const method = await methodFor(locked.dict);
                if (method === "AES") return aesStream(await aesKey(keyFor("AES")), locked);
                return method ? rc4Stream(keyFor("RC4"), locked) : streamFrom(locked);
            },
        };
    };
}

/** The key of the file, for those from before 2008. */
async function oldKey(encrypt: Dict, version: number, id: Bytes): Promise<Bytes | undefined> {
    const [owner, user] = [(await textIn(encrypt, "O")) ?? EMPTY, (await textIn(encrypt, "U")) ?? EMPTY];
    const revision = (await numberIn(encrypt, "R")) ?? 2;
    const bits = version === 1 ? 40 : version === 4 ? 128 : ((await numberIn(encrypt, "Length")) ?? 40);
    const length = Math.min(Math.max(Math.floor(bits / 8), 5), 16);
    const may = new DataView(new ArrayBuffer(4));
    may.setInt32(0, (await numberIn(encrypt, "P")) ?? 0, true);
    const isAboutOpen = revision >= 4 && (await resolved(encrypt.get("EncryptMetadata"))) === false;
    const parts = [FILLER, owner.subarray(0, 32), new Uint8Array(may.buffer), id];
    let key = md5(joined(isAboutOpen ? [...parts, Uint8Array.of(255, 255, 255, 255)] : parts));
    for (let round = 0; revision >= 3 && round < 50; round += 1) key = md5(key.subarray(0, length));
    key = key.subarray(0, length);
    const proof = revision < 3 ? rc4(key)(FILLER) : lockedOften(key, md5(joined([FILLER, id])));
    return isSame(proof.subarray(0, 16), user.subarray(0, 16)) ? key : undefined;
}

/** Locks `bytes` twenty times, each time with a slightly other key. */
function lockedOften(key: Bytes, bytes: Bytes): Bytes {
    for (let round = 0; round < 20; round += 1) bytes = rc4(key.map((byte) => byte ^ round))(bytes);
    return bytes;
}

/** The key of the file, for newer ones. It is locked itself, with a hash of the password. */
async function newKey(encrypt: Dict): Promise<Bytes | undefined> {
    const [user, locked] = [(await textIn(encrypt, "U")) ?? EMPTY, (await textIn(encrypt, "UE")) ?? EMPTY];
    const hash = (await numberIn(encrypt, "R")) === 5 ? (salt: Bytes) => sha(256, salt) : longHash;
    // Behind the hash that proves the password stand 8 bytes that went into it, and 8 for the hash that opens the key.
    const isOpen = isSame(await hash(user.subarray(32, 40)), user.subarray(0, 32));
    if (!isOpen || locked.length < 32) return undefined;
    return decrypted(await aesKey(await hash(user.subarray(40, 48))), new Uint8Array(16), locked.subarray(0, 32));
}

/** The hash of an empty password in revision 6. It takes long on purpose. */
async function longHash(salt: Bytes): Promise<Bytes> {
    let hash = await sha(256, salt);
    for (let round = 0, last = 0; round < 64 || last > round - 32; round += 1) {
        const text = joined(Array.from({ length: 64 }, () => hash));
        const iv = hash.subarray(16, 32);
        const locked = await crypto.subtle.encrypt({ name: "AES-CBC", iv }, await aesKey(hash.subarray(0, 16)), text);
        const blocks = new Uint8Array(locked, 0, text.length);
        const rest = blocks.subarray(0, 16).reduce((sum, byte) => sum + byte, 0) % 3;
        hash = await sha(rest === 0 ? 256 : rest === 1 ? 384 : 512, blocks);
        last = blocks[blocks.length - 1];
    }
    return hash.subarray(0, 32);
}

async function sha(bits: 256 | 384 | 512, bytes: Bytes): Promise<Bytes> {
    return new Uint8Array(await crypto.subtle.digest(`SHA-${bits}`, bytes));
}

function objectKey(key: Bytes, number: number, generation: number, method: Method): Bytes {
    const object = Uint8Array.of(number, number >> 8, number >> 16, generation, generation >> 8);
    const salt = method === "AES" ? toBytes("sAlT") : EMPTY;
    return md5(joined([key, object, salt])).subarray(0, Math.min(key.length + 5, 16));
}

function rc4Stream(key: Bytes, { dict, source, start, size }: Standing): Stream {
    async function* parts() {
        const opens = rc4(key);
        for await (const part of source.parts(start, await size())) yield opens(part);
    }
    return { dict, size, parts };
}

function aesStream(key: CryptoKey, { dict, source, start, size }: Standing): Stream {
    // Before the blocks stand 16 bytes that the first of them is mixed with.
    const first = start + 16;
    const open = async (at: number, length: number) =>
        decrypted(key, await source.read(at - 16, 16), await source.read(at, length));

    async function plainSize() {
        const length = Math.floor((await size()) / 16) * 16 - 16;
        return length > 0 ? length - fillingOf(await open(first + length - 16, 16)) : 0;
    }
    async function* parts() {
        const length = await plainSize();
        for (let at = 0; at < length; at += PART) {
            const blocks = Math.ceil(Math.min(PART, length - at) / 16);
            yield (await open(first + at, blocks * 16)).subarray(0, length - at);
        }
    }
    return { dict, size: plainSize, parts };
}

async function aesText(key: CryptoKey, bytes: Bytes): Promise<Bytes> {
    const end = Math.floor(bytes.length / 16) * 16;
    if (end < 32) return EMPTY;
    const plain = await decrypted(key, bytes.subarray(0, 16), bytes.subarray(16, end));
    return plain.subarray(0, plain.length - fillingOf(plain));
}

/** How many bytes at the end only fill up the last block. Each of them says it. */
function fillingOf(plain: Bytes): number {
    const count = plain[plain.length - 1];
    return count <= 16 ? count : 0;
}

function aesKey(key: Bytes): Promise<CryptoKey> {
    return crypto.subtle.importKey("raw", key, "AES-CBC", false, ["encrypt", "decrypt"]);
}

/** Decrypts whole blocks of 16 bytes. Each is mixed with the one before it, and the first with `iv`. */
async function decrypted(key: CryptoKey, iv: Bytes, blocks: Bytes): Promise<Bytes> {
    // Web Crypto wants a last block that only fills up. What it makes of nothing is such a one.
    const last = await crypto.subtle.encrypt({ name: "AES-CBC", iv: blocks.subarray(-16) }, key, EMPTY);
    const all = joined([blocks, new Uint8Array(last)]);
    return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-CBC", iv }, key, all));
}
