// Unpacks what is in the streams of a PDF, in each of the ways that programs pack them.

import assert from "node:assert/strict";
import { test } from "node:test";
import { isSame } from "../pdf/bytes.ts";
import { deflated, packed, repacked, unpack, unpacked, withPngFilters } from "../pdf/filters.ts";
import { lzwUnpacked } from "../pdf/lzw.ts";
import { dictWith, nameOf, streamOf, type Dict, type Value } from "../pdf/values.ts";
import { bytesOf, textIn } from "./making.ts";

const bytes = (text: string): Uint8Array<ArrayBuffer> => new Uint8Array(bytesOf(text));

/** What is in a stream with these bytes, packed as `Filter` and `DecodeParms` say. */
async function plain(text: string, Filter: Value, DecodeParms: Value = null): Promise<string | undefined> {
    const found = await unpacked(streamOf(dictWith({ Filter, DecodeParms }), bytes(text)));
    return found && textIn(found);
}

test("each way to write bytes as letters is undone, also where the end is missing", async () => {
    const hex = nameOf("ASCIIHexDecode");
    assert.equal(await plain("48 65 6C\n6c 6F>", hex), "Hello");
    assert.equal(await plain("4865 7", hex), "Hep");
    const ascii85 = nameOf("ASCII85Decode");
    assert.equal(await plain("87cURDZ~>", ascii85), "Hello");
    assert.equal(await plain("87cUR\nz DZ", ascii85), "Hell\0\0\0\0o");
    assert.equal(await plain("\x04Hello\xfe!\x80 and more", nameOf("RunLengthDecode")), "Hello!!!");
});

/** The bytes of `text`, again and again. */
function repeated(text: string, times: number): Uint8Array<ArrayBuffer> {
    const one = bytes(text);
    const all = new Uint8Array(one.length * times);
    for (let at = 0; at < all.length; at += one.length) all.set(one, at);
    return all;
}

test("a photo of many megabytes doesn't need many times as much memory, however it is written", async () => {
    const times = 2 << 20;
    const photo = repeated("\0\0\0\0\x01\x02\x03\x04", times);
    const ways = {
        ASCIIHexDecode: "0000000001020304",
        ASCII85Decode: "z!<N?+",
        RunLengthDecode: "\xfd\0\x03\x01\x02\x03\x04",
    };
    for (const [name, eightBytes] of Object.entries(ways)) {
        const found = await unpacked(streamOf(dictWith({ Filter: nameOf(name) }), repeated(eightBytes, times)));
        assert.ok(found && isSame(found, photo), name);
    }
});

test("a few bytes that would become gigabytes give no more than there is room for, and stay as they are", async () => {
    const [runs, ascii85] = [nameOf("RunLengthDecode"), nameOf("ASCII85Decode")];
    // Each time two of these bytes become 128 of them. After the fourth time it would be four gigabytes.
    const four = streamOf(dictWith({ Filter: Array.from({ length: 5 }, () => runs) }), bytes("\x81\x81\x81\x81"));
    // Two of these become 128 letters, each of which stands for four bytes.
    const letters = streamOf(dictWith({ Filter: [runs, ascii85] }), repeated("\x81z", 600_000));
    for (const stream of [four, letters]) {
        assert.equal((await unpacked(stream))?.length, 256 << 20);
        assert.equal(await repacked(stream), undefined);
    }
    // The room can end within five of the letters.
    const within = repeated("z", (64 << 20) + 2);
    within.set(bytes("!!"));
    assert.equal((await unpacked(streamOf(dictWith({ Filter: ascii85 }), within)))?.length, 256 << 20);
    // Flate ends a little earlier, and doesn't fill the room.
    const flate = [nameOf("FlateDecode"), runs];
    const almost = streamOf(dictWith({ Filter: flate }), await deflated(new Uint8Array((256 << 20) + 1)));
    assert.equal(await unpacked(almost), undefined);
    // Nothing is made of what was cut off.
    const more = streamOf(dictWith({ Filter: Array.from({ length: 6 }, () => runs) }), bytes("\x81\x81\x81\x81"));
    assert.equal(await unpacked(more), undefined);
    const { buffer, length } = lzwUnpacked(bytes(lzwPacked("a".repeat(20_000), 1)), 1, 9_000);
    assert.ok(length >= 9_000 && buffer.byteLength < 9_000 + 4_097);
});

test("LZW is undone, with codes that get longer early or late", async () => {
    // This is the example of the standard.
    const example = "\x80\x0b\x60\x50\x22\x0c\x0c\x85\x01";
    assert.equal(await plain(example, nameOf("LZWDecode")), "-----A---B");
    assert.equal(await plain(example, nameOf("LZW"), dictWith({ EarlyChange: 0 })), "-----A---B");
    const texts = [Array.from({ length: 5_000 }, (_, at) => `${at * at}`).join(" "), "a".repeat(20_000)];
    for (const early of [0, 1]) {
        const options = dictWith({ EarlyChange: early });
        for (const text of texts) {
            assert.equal(await plain(lzwPacked(text, early), nameOf("LZWDecode"), options), text);
        }
    }
});

test("several filters are undone one after another", async () => {
    const zipped = textIn(await deflated(bytes("Hello")));
    const digits = Array.from(bytesOf(zipped), (byte) => byte.toString(16).padStart(2, "0")).join("");
    assert.equal(await plain(digits, [nameOf("AHx"), nameOf("Fl")]), "Hello");
});

test("rows of a picture come back, whichever filter each of them has", async () => {
    // Each begins with the number of its filter. What they become is worked out by hand, as the standard of PNG says it.
    const small = [
        [0, 10, 20],
        [1, 5, 7],
        [2, 1, 1],
        [3, 1, 2],
        [4, 1, 1],
        [0, 2, 4],
        // Here the value above and the one before that are as near as each other, and the one above goes first.
        [4, 255, 3],
    ];
    const options = dictWith({ Predictor: 10, Columns: 2 });
    const packedRows = textIn(await deflated(Uint8Array.from(small.flat())));
    const values = [10, 20, 5, 12, 6, 13, 4, 10, 5, 11, 2, 4, 1, 7];
    assert.equal(await plain(packedRows, nameOf("FlateDecode"), options), String.fromCharCode(...values));

    const picture = Uint8Array.from({ length: 50 * 12 }, (_, at) => (at * at * 37) >> 3);
    const filters = Uint8Array.from({ length: 50 }, (_, row) => row % 5);
    const rows = await deflated(withPngFilters(picture, 12, 3, filters));
    const png = dictWith({ Predictor: 15, Colors: 3, Columns: 4 });
    assert.equal(await plain(textIn(rows), nameOf("FlateDecode"), png), textIn(picture));
    // The way of TIFF: each value is the difference to the one before it.
    const tiff = dictWith({ Predictor: 2, Colors: 1, Columns: 4 });
    const differences = await deflated(Uint8Array.of(10, 1, 1, 1, 200, 100, 0, 255));
    assert.equal(
        await plain(textIn(differences), nameOf("FlateDecode"), tiff),
        textIn(Uint8Array.of(10, 11, 12, 13, 200, 44, 44, 43)),
    );
});

test("a stream that is cut off or has a mistake in it gives what comes before that", async () => {
    const text = Array.from({ length: 20_000 }, (_, at) => `${at * 7919}`).join(" ");
    const zipped = textIn(await deflated(bytes(text)));
    const cut = await plain(zipped.slice(0, zipped.length / 2), nameOf("FlateDecode"));
    assert.ok(cut && cut.length > text.length / 4 && text.startsWith(cut));
    // The sum at the end is wrong, and something hangs behind it.
    assert.equal(await plain(`${zipped.slice(0, -4)}\0\0\0\0\r\n\r\n`, nameOf("FlateDecode")), text);
    assert.equal(await plain("no such thing", nameOf("FlateDecode")), "");
});

test("a picture stays packed as it is", async () => {
    const dict = dictWith({ Filter: [nameOf("ASCIIHexDecode"), nameOf("DCTDecode")] });
    const { bytes: jpeg, left } = await unpack(streamOf(dict, bytes("FFD8")));
    assert.deepEqual([textIn(jpeg), left.map(({ name }) => name)], ["\xff\xd8", ["DCTDecode"]]);
    assert.equal(await unpacked(streamOf(dict, bytes("FFD8"))), undefined);
});

test("a stream is packed anew only if that makes it smaller, and it says how then", async () => {
    const long = "one two three ".repeat(100);
    const filtersOf = async (dict: Dict, text: string) => {
        const better = await repacked(streamOf(dict, bytes(text)));
        return (
            better && [better.dict.get("Filter"), better.dict.get("DecodeParms"), (await better.size()) < text.length]
        );
    };
    assert.deepEqual(await filtersOf(new Map(), long), [nameOf("FlateDecode"), null, true]);
    const zipped = await packed(new Map(), bytes(long));
    assert.equal(await repacked(zipped), undefined);
    assert.equal(await filtersOf(new Map(), "short"), undefined);
    const jpeg = dictWith({ Filter: [nameOf("ASCIIHexDecode"), nameOf("DCTDecode")], DecodeParms: [null, null] });
    assert.deepEqual(await filtersOf(jpeg, "FFD8FFE0"), [[nameOf("DCTDecode")], [null], true]);
});

/** Packs `text` as LZW does, the plain way. The codes get longer when the table is full, or one `early`. */
function lzwPacked(text: string, early: number): string {
    const [CLEAR, END] = [256, 257];
    let table = new Map<string, number>();
    let bits = "";
    const codeOf = (known: string) => (known.length === 1 ? known.charCodeAt(0) : table.get(known));
    const put = (code: number | undefined) => {
        const width = Math.max(9, Math.ceil(Math.log2(258 + table.size + early)));
        bits += (code ?? 0).toString(2).padStart(Math.min(12, width), "0");
    };
    put(CLEAR);
    let known = "";
    for (const sign of text) {
        if (codeOf(known + sign) !== undefined) {
            known += sign;
            continue;
        }
        put(codeOf(known));
        table.set(known + sign, 258 + table.size);
        known = sign;
        if (table.size < 4093 - 258) continue;
        put(codeOf(known));
        put(CLEAR);
        table = new Map();
        known = "";
    }
    if (known) put(codeOf(known));
    put(END);
    return (bits.match(/.{1,8}/g) ?? []).map((byte) => String.fromCharCode(parseInt(byte.padEnd(8, "0"), 2))).join("");
}
