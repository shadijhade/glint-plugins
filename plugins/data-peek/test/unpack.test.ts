// Tests what unpacks the pages of Parquet and the buffers of Arrow. Other programs packed what is unpacked here.

import assert from "node:assert/strict";
import { test } from "node:test";
import { asBroken } from "../data/broken.ts";
import { utf8From } from "../data/bytes.ts";
import { unpackPage } from "../unpack/codecs.ts";
import { gunzip } from "../unpack/gzip.ts";
import { unpackLz4, unpackLz4Frame, unpackOldLz4 } from "../unpack/lz4.ts";
import { unpackAll } from "../unpack/output.ts";
import { unsnap } from "../unpack/snappy.ts";
import { unpackZstd } from "../unpack/zstd/unpack.ts";
import { BROKEN, type Bytes, fromBase64, gzipped, highFirst, joined, lowFirst, utf8 } from "./bytes.ts";

const CITIES = ["Oslo", "Paris", "Rome", "Bern"];

/** Lines that have much in common with those before them, but are never the same. */
const lines = (count: number): string =>
    Array.from({ length: count }, (_, n) => `row ${n}: ${CITIES[((n * n) % 7) % 4]} ${(n * 37) % 100}.5\n`).join("");

const sentences = (count: number): string => "The same sentence comes again and again. ".repeat(count);

/** 60 lines, by `Snappy.CompressToArray` of Snappier 1.3.1. */
const SNAPPY = fromBase64(`
uQg8cm93IDA6IE9zbG8gMC41CgEQKDE6IFBhcmlzIDM3DRIAMg0iBDc0DREkMzogUm9tZSAxMQ0RADQNEQQ0OA0RADUNMwQ4NQ0RADYRVgQyMg0SADcN
IwQ1OQ0RADgRIwQ5Ng0SADkNIwQzMw0RBDEwDWkANxWuADEREhEjEa4ANBGuBDEzEVkAOBGwBDE0DVoAMRGxBDE1ESUANRGzBDE2DSUAORGzCDE3Ogn5
ADIRtAQxOA0SADYRtAAxFbUNkQQyMBFaADQRtQQyMQ1aADcRtgQyMhElADERtwQyMw0lADURtgAyMWcAOBG2BDI1DX8AMhG1ADIRtQA2EbUEMjcRWwA5
EbYEMjgNWwAzEbYEMjkRJQA3EbgEMzANJQAxEbcAMzFsADQRtwQzMg2AADgRtgAzEbYAMhG2BDM0EVsANRG3BDM1DVsAORG3BDM2ESUAMxG4BDM3DSUA
NhG3ADM1bS1bBDM5DX8ANBG1ADQRtQA4EbUENDERWgAxEbYENDINWgA1EbYENDMRJQA5EbcENDQNJQAyEbYANDFtADYRtgQ0Ng2AEbQANBG0ADMRtAA0
VdYANxG2ADRRIgAxEbYENTARfwA1EbcENTENfwA4EbYANTFsADIRtgA1cYgANhG1ADURtQA5EbUENTURWwAzEbYENTYNWwA3EbcENTcRJRG3ADVRIgA0
EbY0NTk6IFJvbWUgODMuNQo=
`);

/** 60 lines, by `LZ4_compress_HC` of liblz4 1.11.1. */
const LZ4 = fromBase64(`
8AFyb3cgMDogT3NsbyAwLjUKEACzMTogUGFyaXMgMzcSABMyIgAjNzQRAKMzOiBSb21lIDExEQATNBEAIzQ4EQATNTMAIzg1EQAUNlYAIzIyEgATNyMA
IzU5EQAUOCMAIzk2EgATOSMAJDMznAATMGkAFTeuABQxEgAEEQAErgAUNK4AJDEzWQAUOLAAIzE0JQAUMbEAJDE1JQAUNbMAIzE2JQAUObMAIzE3bQAU
MrQAIzE4EgAUNrQAFTG1AAQ+ARQwWgAUNLUAJDIxUgEFYwEUMiUAFDG3ACQyMyEBBLYAFDJnARQ4tgAkMjWRAAS1ABQytQAUNrUAJTI3WAEEtgAkMjik
AAS2ACQyOSUAFDe4ABQzGQIUMbcAFDNsARQ0twAkMzKSAAUbAgS2ABQytgAlMzRaAQS3ABQzHwIUObcAFTMgAhQzuAAUMyECFDa3ABUzbQEEEQAUOZEA
BLUAFDS1ABQ4tQAVNNACFDG2ABQ0IwIUNbYAFTQjAhU50wIEIwIUMrYAFDRtARQ2tgAkNDZ/AQQRAAS0ABQztAAVNNYCFDe2ABQ0IgIUMbYAFTUjAhQ1
twAUNSMCFDi2ABQ1bAEUMrYAFDWIAxQ2tQAUNbUAFTmJAwXYAhQztgAUNSMCFDe3ABY1IwIEEgAEIgIUNLYAFDVsAVA4My41Cg==
`);

/**
 * 70,000 letters of the sentence, by `LZ4F_compressFrame` of liblz4 1.11.1: two blocks that belong together, with
 * checksums.
 */
const LZ4_FRAME = fromBase64(`
BCJNGFxAcBEBAAAAAADjMQEAAPISVGhlIHNhbWUgc2VudGVuY2UgY29tZXMgYWdhaW4gYW5kCgAvLiApAP//////////////////////////////////
////////////////////////////////////////////////////////////////////////////////////////////////////////////////////
////////////////////////////////////////////////////////////////////////////////////////////////////////////////////
//////////////////////////////////////////////////////////////////////////+/UGVuY2UgXBZ3hRsAAAAPKQD/////////////////
/////2lQIHNlbnRckx5UAAAAAM6LCGg=
`);

/** 300 lines, by `zstdCompressSync` of Node 26 with libzstd 1.5.7. */
const ZSTD = fromBase64(`
KLUv/WANFd0fAAakSReQt9BisMWurtUR9Oe7Ftndm2SHrp4KcFQARwA3ADdojLmxkfGQhwyEiDHqaNhdTc9szhC/yhGCIDKvj2ZGU9SGoiIK4RhHZzf1
NDYmogaCA4WAITGkrmFAKFgMBBgSGhIUi8IcEAaFAQKAIYEwJCgWAQ6ECAfhCA2hIBRhIRwIEdJ9dnNendzRjTsb08zErGzYGdllJWVVjSqq62pIKhIi
okFHQ5ONzNSMuaF5bGaUkkFCspyMKCYS/+mc58l5ejammWk67IzssrRqVFFZKhUJSTo02cg4ekPz2DiqJC6KqoxBw6EqQ4ervu2uSq6nGoU5DLrvr5M7
uv9NzH6yy0rqL6rr6p+IBv2PzNT8PzPKT7Isyz+mMcY3/v/H/3797+e4/v//B4IoqLI59x77GVIMDmI0R+4DEsBQEBK8ViRO8gZCYIWv8vfJCXiCVXDO
84DjIEFoi/Bj965MAsqsDiF4FjBG+A3eFU4N3pRWRKl2wTvvBaYRnim8SbopS8RS7YKXfCcwRvjM8CbETVkikq27gqt9IByhc8OpbZsyiSi3roLztMBQ
ITc85vDm1KZUEUltzxY8F5hGeIVwL82mLBFLtQWvqH5gdgiTHlsnvGVjM5CI5NoE7/Vm4FrDs4Y3/rXvN7dcQnA/priCAxcJgQhfgnF9lcKf2f4heD30
0EXgAQmrBPeCYk1l4pdfSPBDusD2haUEb6Vqmm6XzTH3gs/kwm9WLFjXs1gZ+AVjk/jkYQiuBzRYIjaObYnRgjVfEh5EDdwl4La9Axr4joO2BveaQSO9
Zc+b81xgitCXwbtTsCJzDyK3fYrASEKBhZvfwTm2w63tHh8QLDwJrxiuJA+CyzYi2cR8gRAJdvc0hoPWwTevXXRtmx8IkvBs4SM7aHS1bFZzlg+MFNoy
vHcNVkC98bTU6WB40B8EFkyDScia73BL2Ex6BWnto+tIUmMI0bBwnQlBhLYdtB1oh5/9WGMvfUbLkOXX7WKwufOKzto5x9EbmzBQ83nakBoEodnWzHbI
DN/OWkKP0BiThaxv2eFZdlvZ6s1mLuWizBBio/ld8kjQBE9ALVCLKyR5mwkvhuQL4XSxn+JWjVrOj9GIlvsBSqQN7C47+Wke3ypo24DM721AKhEgjNnU
B5nyJmlKyLDaanGbhBy7SbBKBAjFNhjkWW+KJRJWMEEAStsSFi+/MQ0mttyW8J3N0C0q/RQEAudVlIla0wCDQ2LSFxxBouYRTkB7vMvcnFRSHfX2F6Dp
Rki8K94LrsQo41HD05mBRMQVV10pyIXzJFr/rYtwhgEH8iI8oiHDkcf8oJfwEPSa8wjegKiTawbYa2s0T+YaEWMUeQLXgNEK
`);

/** The sentence 4,000 times in two blocks, by the same with level 19 and a checksum. */
const ZSTD_LONG = fromBase64(
    "KLUv/aSggAIAXAEAMoIHDMA9c02JKt8/WrvmCQdSuaKYnCt3XqPVWvxK4ddFAgDU/0xlnGLlCVUAAAABAJ2A739dAwEp95DX",
);

/** "no less", which is too short to be packed, and 300,000 times the letter A. */
const ZSTD_PLAIN = fromBase64("KLUv/SAHOQAAbm8gbGVzcw==");
const ZSTD_SAME = fromBase64("KLUv/aDgkwQAVAAAEEFBAQD7/znAAgIAEEEDnwRB");

const unframed = (bytes: Uint8Array, size: number) => unpackAll(unpackLz4Frame, bytes, size);
const unzstd = (bytes: Uint8Array, size: number) => unpackAll(unpackZstd, bytes, size);

test("Snappy is unpacked", () => {
    assert.equal(utf8From(unsnap(SNAPPY, lines(60).length)), lines(60));
});

test("GZIP is unpacked, also if there are several members", async () => {
    const texts = [lines(60), sentences(4000), "", lines(300)];
    const members = joined(await Promise.all(texts.map((text) => gzipped(utf8(text)))));
    assert.equal(utf8From(await gunzip(members, texts.join("").length)), texts.join(""));
});

test("LZ4 is unpacked: a block by itself, and the frames of Arrow", async () => {
    assert.equal(utf8From(unpackLz4(LZ4, lines(60).length)), lines(60));
    assert.equal(utf8From(await unframed(LZ4_FRAME, 70_000)), sentences(4000).slice(0, 70_000));
});

test("LZ4 as Parquet had it at first is unpacked: the blocks of Hadoop, and what others wrote", async () => {
    const size = lines(60).length;
    const part = joined([highFirst(LZ4.length, 4), LZ4]);
    const written: [packed: Bytes, text: string][] = [
        [joined([highFirst(size, 4), part, highFirst(size, 4), part]), lines(60).repeat(2)],
        // One long block in two parts.
        [joined([highFirst(size * 2, 4), part, part]), lines(60).repeat(2)],
        [LZ4, lines(60)],
        [LZ4_FRAME, sentences(4000).slice(0, 70_000)],
    ];
    for (const [packed, text] of written) assert.equal(utf8From(await unpackOldLz4(packed, text.length)), text);
});

test("nothing can be packed as nothing at all", async () => {
    for (const codec of [1, 2, 5, 6, 7]) assert.equal((await unpackPage(new Uint8Array(0), codec, 0)).length, 0);
});

test("Zstandard is unpacked: with codes for letters and lengths, as it is, and with one byte that comes again", async () => {
    assert.equal(utf8From(await unzstd(ZSTD, lines(300).length)), lines(300));
    assert.equal(utf8From(await unzstd(ZSTD_LONG, sentences(4000).length)), sentences(4000));
    assert.equal(utf8From(await unzstd(ZSTD_PLAIN, 7)), "no less");
    assert.equal(utf8From(await unzstd(ZSTD_SAME, 300_000)), "A".repeat(300_000));
});

test("frames of Zstandard follow one another, and those that say something else are passed over", async () => {
    const other = joined([lowFirst(0x184d2a53, 4), lowFirst(3, 4), [1, 2, 3]]);
    const all = joined([other, ZSTD_PLAIN, other, ZSTD_PLAIN]);
    assert.equal(utf8From(await unzstd(all, 14)), "no lessno less");
});

test("a way back that is cut off at the end is broken, though all bytes would be there", () => {
    /** The letter A, and then what repeats it four times: the way back has one, two or four bytes in Snappy. */
    const five: [unpack: typeof unsnap, packed: number[]][] = [
        [unpackLz4, [0x10, 65, 1, 0]],
        [unsnap, [5, 0, 65, 0x01, 1]],
        [unsnap, [5, 0, 65, 0x0e, 1, 0]],
        [unsnap, [5, 0, 65, 0x0f, 1, 0, 0, 0]],
    ];
    for (const [unpack, packed] of five) {
        assert.equal(utf8From(unpack(Uint8Array.from(packed), 5)), "AAAAA");
        assert.throws(() => unpack(Uint8Array.from(packed.slice(0, -1)), 5), { message: BROKEN });
    }
});

/** Each way to unpack, with something for it and how long that gets. */
type Way = (bytes: Uint8Array, size: number) => Uint8Array | Promise<Uint8Array>;
const ways: [name: string, unpack: Way, packed: Bytes, size: number][] = [
    ["Snappy", unsnap, SNAPPY, lines(60).length],
    ["GZIP", gunzip, await gzipped(utf8(lines(60))), lines(60).length],
    ["LZ4", unpackLz4, LZ4, lines(60).length],
    ["LZ4 frames", unframed, LZ4_FRAME, 70_000],
    ["Zstandard", unzstd, ZSTD, lines(300).length],
    ["Zstandard of a long text", unzstd, ZSTD_LONG, sentences(4000).length],
];

for (const [name, unpack, packed, size] of ways) {
    const isBroken = (error: unknown) => BROKEN.test(String(asBroken(error)));

    test(`${name}: what is cut off is broken, wherever it ends`, async () => {
        // The last bytes of some are a checksum, which nobody looks at.
        for (let end = 0; end < packed.length - 8; end += 1) {
            await assert.rejects(async () => unpack(packed.subarray(0, end), size), isBroken);
        }
    });

    test(`${name}: another length than the one that is told is broken`, async () => {
        await assert.rejects(async () => unpack(packed, size - 1), isBroken);
        await assert.rejects(async () => unpack(packed, size + 1), isBroken);
        // Nobody has so much memory, and it is refused before anybody asks for that.
        await assert.rejects(async () => unpack(packed, 2 ** 45), isBroken);
    });
}
