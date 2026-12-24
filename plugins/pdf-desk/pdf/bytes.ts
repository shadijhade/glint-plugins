// Bytes, and what is done with them all over: they are joined, compared, and read as texts and numbers.

export type Bytes = Uint8Array<ArrayBuffer>;

/** `bytes` as a text in which each character is one of them. */
export function latin(bytes: Bytes): string {
    let text = "";
    for (let at = 0; at < bytes.length; at += 4096) text += String.fromCharCode(...bytes.subarray(at, at + 4096));
    return text;
}

/** The bytes of a text that has one in each character. */
export function toBytes(text: string): Bytes {
    const bytes = new Uint8Array(text.length);
    for (let at = 0; at < text.length; at += 1) bytes[at] = text.charCodeAt(at);
    return bytes;
}

export function joined(parts: readonly Bytes[]): Bytes {
    if (parts.length === 1) return parts[0];
    const all = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
    let at = 0;
    for (const part of parts) {
        all.set(part, at);
        at += part.length;
    }
    return all;
}

/** All that comes in `parts`, together. */
export async function gathered(parts: AsyncIterable<Bytes> | Iterable<Bytes>): Promise<Bytes> {
    const all: Bytes[] = [];
    for await (const part of parts) all.push(part);
    return joined(all);
}

export function isSame(bytes: Bytes, others: Bytes): boolean {
    return bytes.length === others.length && bytes.every((byte, at) => byte === others[at]);
}

/** The number that `length` bytes from `at` on are, the greatest first. */
export function integerAt(bytes: Bytes, at: number, length: number): number {
    return bytes.subarray(at, at + length).reduce((number, byte) => number * 256 + byte, 0);
}

/** `number` as `length` bytes, the greatest first. */
export function integerBytes(number: number, length: number): Bytes {
    const bytes = new Uint8Array(length);
    for (let at = length - 1; at >= 0; at -= 1) {
        bytes[at] = number % 256;
        number = Math.floor(number / 256);
    }
    return bytes;
}
