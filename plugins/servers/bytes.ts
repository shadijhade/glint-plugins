// Bytes, as all kinds of servers need them.

/** All `parts`, one after another. */
export function joined(parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
    const all = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
    let at = 0;
    for (const part of parts) {
        all.set(part, at);
        at += part.length;
    }
    return all;
}

/** Bytes as hexadecimal digits. */
export const hex = (bytes: Uint8Array) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

/** What comes in `parts` of any size, in pieces of `length` bytes. Only the last one can be shorter. */
export async function* inPieces(
    parts: AsyncIterable<Uint8Array>,
    length: number,
): AsyncIterableIterator<{ at: number; piece: Uint8Array<ArrayBuffer> }> {
    let at = 0;
    let held: Uint8Array[] = [];
    let has = 0;
    for await (let part of parts) {
        while (has + part.length >= length) {
            const rest = length - has;
            yield { at, piece: joined([...held, part.subarray(0, rest)]) };
            at += length;
            part = part.subarray(rest);
            held = [];
            has = 0;
        }
        if (part.length) held.push(part);
        has += part.length;
    }
    if (has) yield { at, piece: joined(held) };
}
