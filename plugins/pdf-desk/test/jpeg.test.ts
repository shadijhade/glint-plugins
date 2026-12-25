// Takes out of a JPEG, or a JPEG 2000, what it says of itself, and leaves its picture as it is.

import assert from "node:assert/strict";
import { test } from "node:test";
import { toBytes } from "../pdf/bytes.ts";
import { bareJpeg } from "../picture/jpeg.ts";
import { bareJpeg2000 } from "../picture/jpeg2000.ts";
import { JPEG, jpegHeld, jpegWith } from "./drawing.ts";

test("a photo that was held on its side isn't turned twice", () => {
    // A PDF doesn't look at what the photo says of that, so Glint isn't to see it.
    assert.deepEqual(bareJpeg(new Uint8Array(jpegHeld(6))), JPEG);
    assert.deepEqual(bareJpeg(new Uint8Array(jpegWith(0xe2, "ICC_PROFILE\0\x01\x01what its colors are"))), JPEG);
    // This one says how its colors are to be read.
    const byAdobe = jpegWith(0xee, "Adobe\0d\0\0\0\0\x01");
    assert.deepEqual(bareJpeg(new Uint8Array(byAdobe)), byAdobe);
});

test("a photo that gets clearer step by step keeps all of its steps", () => {
    // In the data of a step, a 0 or a mark without a length follows each byte of 255. Tables can have the end mark.
    const step = "\xff\xda\0\x08\x01\x01\0\0\x3f\0ab\xff\0\xd9\xff\xd0cd";
    const photo = `\xff\xd8${step}\xff\xc4\0\x06\xff\xd9\xff\xd9${step}\xff\xff\xd9`;
    assert.deepEqual(bareJpeg(toBytes(`${photo}\xff\xd8 and another one \xff\xd9`)), toBytes(photo));
    // Bytes of a broken step can look like a part with words, but no other part follows them.
    const broken = photo.replace("ab", "ab\xff\xe1\x01\0");
    assert.deepEqual(bareJpeg(toBytes(broken)), toBytes(broken));
    // Without an end, nothing says what doesn't belong to it. The second one ends within the length of a table.
    for (const cutOff of [photo.slice(0, 30), "\xff\xd8\xff\xdb\0\x03a\xff\xc4\0"].map(toBytes)) {
        assert.deepEqual(bareJpeg(cutOff), cutOff);
    }
});

test("a photo keeps nothing that only says something of it, wherever that stands", () => {
    const part = (kind: string, text: string) => `\xff${kind}\0${String.fromCharCode(text.length + 2)}${text}`;
    // How large the pixels are, and how large the small copy is that can follow.
    const jfif = (copy: string) => part("\xe0", `JFIF\0\x01\x02\x01\0\x48\0\x48${copy}`);
    const adobe = "Adobe\0\x64\0\0\0\0\x01";
    const [table, scan] = [part("\xc4", "\xff\xd9"), `${part("\xda", "\x01\x01\0\0\x3f\0")}ab\xff\0cd`];
    const said = [
        ...["\r\n\xff\xd8", jfif("\x02\x01Secret"), part("\xe0", "JFXX\0\x13Secret"), part("\xee", `${adobe}Secret`)],
        // The first of these is longer than it says. A decoder passes over the rest of it.
        ...[`${part("\xe1", "Exif\0\0Secret")}Secret`, part("\xee", "Secret"), table, scan],
        ...[part("\xfe", "Secret"), table, part("\xe1", "Secret"), scan, "\xff\xd9Secret"],
    ];
    const bare = ["\r\n\xff\xd8", jfif("\0\0"), part("\xee", adobe), table, scan, table, scan, "\xff\xd9"];
    assert.deepEqual(bareJpeg(toBytes(said.join(""))), toBytes(bare.join("")));
});

test("a JPEG 2000 keeps its picture, and no box that only says something of it", () => {
    const number = (value: number) => `\0\0\0${String.fromCharCode(value)}`;
    const box = (name: string, inside: string) => `${number(inside.length + 8)}${name}${inside}`;
    const said = ["xml ", "uuid", "uinf", "jp2i", "asoc"].map((name) => box(name, "Secret")).join("");
    const [mark, head, picture] = [box("jP  ", "\r\n\x87\n"), box("jp2h", "how large it is"), box("jp2c", "xml ")];
    const long = `${number(1)}jp2c${number(0)}${number(20)}xml `;
    // The last one can go on to the end, and one that is cut off does.
    const last = [picture, long, "\0\0\0\0jp2cxml ", box("jp2c", "cut off").slice(0, -3)];
    for (const end of last) {
        const file = [mark, said, head, long, said, picture, said, end].join("");
        assert.deepEqual(bareJpeg2000(toBytes(file)), toBytes([mark, head, long, picture, end].join("")));
    }
    // Some have no boxes, in others one says where in the file the pieces of the picture are, and lengths can be wrong.
    const wrong = [`\0\0\x01\0xml Secret${picture}`, `${number(7)}xml Secret${picture}`].map((words) => mark + words);
    for (const whole of ["\xff\x4f\xff\x51\0\x29xml ", `${mark}${said}${box("ftbl", "pieces")}`, "", "\0", ...wrong]) {
        assert.deepEqual(bareJpeg2000(toBytes(whole)), toBytes(whole));
    }
});
