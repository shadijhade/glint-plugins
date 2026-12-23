// The name that a color profile (ICC) has for itself.

import { integerAt, latin, textOf, type Bytes } from "./bytes.ts";

/** Behind the head of a profile stand how many parts it has, and then where each of them is. */
const PARTS_AT = 128;

/** The most parts that are looked through. Real ones have about twenty. */
const MOST_PARTS = 100;

/** What a profile says of itself: "Display P3". It is empty when it says nothing. */
export function nameOfProfile(profile: Bytes): string {
    const count = Math.min(integerAt(profile, PARTS_AT, 4), MOST_PARTS);
    for (let at = PARTS_AT + 4; at < PARTS_AT + 4 + count * 12; at += 12) {
        if (latin(profile.subarray(at, at + 4)) !== "desc") continue;
        const part = profile.subarray(integerAt(profile, at + 4, 4));
        // The older kind is in plain letters, and the newer one in several languages, of which the first will do.
        if (latin(part.subarray(0, 4)) === "desc") return textOf(part.subarray(12, 12 + integerAt(part, 8, 4)));
        const [length, start] = [integerAt(part, 20, 4), integerAt(part, 24, 4)];
        return new TextDecoder("utf-16be").decode(part.subarray(start, start + length)).trim();
    }
    return "";
}
