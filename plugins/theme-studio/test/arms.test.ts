// A name always has the same coat of arms, and that keeps to the rules of heraldry. The window that belongs to it can
// be read, and Glint takes its drawings.

import assert from "node:assert/strict";
import { test } from "node:test";
import { armsOf, nameOf, shieldOf, themeOf } from "../making/arms.ts";
import { isMetal } from "../making/arms/tinctures.ts";
import { pairs, ready } from "../making/check.ts";
import { styleOf } from "../making/theme.ts";
import { seenOf } from "./seen.ts";

const NAMES = Array.from({ length: 300 }, (_, nth) => `house ${nth}`);

/** The first six coats of arms of a name. */
const sixOf = (name: string) => Array.from({ length: 6 }, (_, nth) => armsOf(name, nth));

test("a name has the same arms however it is written, and each other name has its own", () => {
    for (const written of ["zoe muller", "  ZOË   MÜLLER ", "Zoe\u0308 Mu\u0308ller"]) {
        assert.deepEqual(armsOf(written), armsOf("Zoë Müller"));
    }
    assert.equal(new Set(NAMES.map((name) => shieldOf(armsOf(name)))).size, NAMES.length);
});

test("metal never lies on metal, nor a colour on a colour", () => {
    for (const arms of NAMES.flatMap(sixOf)) {
        const { field, ordinary, charges, colours } = arms;
        const said = JSON.stringify(arms);
        if (ordinary) assert.notEqual(isMetal(ordinary.tincture), isMetal(field.tincture), said);
        for (const { tincture, on, isCountered } of charges) {
            const areOther = on.every((ground) => isMetal(ground) !== isMetal(tincture));
            // One that changes with the field has the metal on the colour, and the colour on the metal.
            assert.ok(isCountered ? isMetal(on[0]) !== isMetal(on[1]) : areOther, said);
        }
        // Two colours may only lie side by side, under a charge of metal.
        const isMixed = field.second !== undefined && isMetal(field.second) !== isMetal(field.tincture);
        assert.ok(!field.second || isMixed || colours.length === 2, said);
    }
});

test("six coats of arms of a name have six charges and six kinds of windows", () => {
    for (const six of NAMES.slice(0, 50).map(sixOf)) {
        const kinds = six.map((arms) => {
            const { sheet, head, headCover } = styleOf(themeOf(arms));
            return `${sheet} ${head} ${headCover}`;
        });
        assert.equal(new Set(six.map(nameOf)).size, 6);
        assert.equal(new Set(kinds).size, 6);
    }
});

test("each window can be read by day and by night, and Glint takes its drawings", () => {
    for (const [nth, name] of NAMES.entries()) {
        const theme = themeOf(armsOf(name, nth % 6));
        const seen = { light: seenOf(theme, false), dark: seenOf(theme, true) };
        const unread = [...pairs(seen.light), ...pairs(seen.dark)].filter(({ ratio, least }) => ratio < least);
        const lacking = ready(theme, seen).filter(
            ({ id, isDone }) => !isDone && !["author", "about", "tags"].includes(id),
        );
        assert.deepEqual([...unread, ...lacking], [], name);
        // Glint only takes whole numbers for the place of a sticker, and has its own instead of any other.
        const parts = JSON.stringify(styleOf(theme).stickers).match(/\d+\.\d+/g);
        assert.equal(parts, null, name);
    }
});
