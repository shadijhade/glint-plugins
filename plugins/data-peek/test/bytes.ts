// Puts bytes together, for the files that the tests make.

export type Bytes = Uint8Array<ArrayBuffer>;

/** What the person reads where bytes are missing or make no sense. */
export const BROKEN = /The file is broken, or a part of it is missing/;

export function joined(parts: Iterable<Uint8Array | readonly number[]>): Bytes {
    const all = [...parts];
    const bytes = new Uint8Array(all.reduce((length, part) => length + part.length, 0));
    let at = 0;
    for (const part of all) {
        bytes.set(part, at);
        at += part.length;
    }
    return bytes;
}

export const utf8 = (text: string): Bytes => new TextEncoder().encode(text);

export const fromBase64 = (text: string): Bytes => Uint8Array.from(atob(text), (character) => character.charCodeAt(0));

export async function gzipped(bytes: Bytes): Promise<Bytes> {
    const packed = new Blob([bytes]).stream().pipeThrough(new CompressionStream("gzip"));
    return new Uint8Array(await new Response(packed).arrayBuffer());
}

/** Bytes that were packed with gzip, to be shorter in a test. */
export async function unzipped(text: string): Promise<Bytes> {
    const packed = new Blob([fromBase64(text)]).stream();
    return new Uint8Array(await new Response(packed.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
}

/** So many bytes of a whole number, the lowest first. */
export function lowFirst(number: number | bigint, width: number): Bytes {
    const whole = BigInt.asUintN(width * 8, BigInt(number));
    return Uint8Array.from({ length: width }, (_, index) => Number((whole >> BigInt(index * 8)) & 255n));
}

export const highFirst = (number: number | bigint, width: number): Bytes => lowFirst(number, width).reverse();

/** A number in groups of seven bits, the lowest first. */
export function groups(number: number | bigint): number[] {
    const all: number[] = [];
    for (let left = BigInt(number); ; left >>= 7n) {
        if (left < 128n) return [...all, Number(left)];
        all.push(Number(left & 127n) | 128);
    }
}

/** Numbers with only so many bits, one right behind the other, the lowest bits first. */
export function packed(numbers: readonly (number | bigint)[], width: number): Bytes {
    const bytes = new Uint8Array(Math.ceil((numbers.length * width) / 8));
    for (const [index, number] of numbers.entries()) {
        for (let bit = 0; bit < width; bit += 1) {
            const at = index * width + bit;
            if ((BigInt(number) >> BigInt(bit)) & 1n) bytes[at >> 3] |= 1 << (at & 7);
        }
    }
    return bytes;
}
