// Bounded binary readers (random-access file source, slice reader, and bit/Exp-Golomb reader).

import type { Item } from "glint";

const utf8 = new TextDecoder("utf-8", { fatal: false });
const latin1 = new TextDecoder("iso-8859-1", { fatal: false });
const utf16be = new TextDecoder("utf-16be", { fatal: false });
const utf16le = new TextDecoder("utf-16le", { fatal: false });

export function decodeUtf8(bytes: Uint8Array): string {
    return utf8.decode(bytes).replace(/\0+$/, "").trim();
}

export function decodeLatin1(bytes: Uint8Array): string {
    return latin1.decode(bytes).replace(/\0+$/, "").trim();
}

export function decodeUtf16(bytes: Uint8Array, littleEndian = true): string {
    if (bytes.length >= 2) {
        if (bytes[0] === 0xfe && bytes[1] === 0xff) {
            return utf16be.decode(bytes.subarray(2)).replace(/\0+$/, "").trim();
        }
        if (bytes[0] === 0xff && bytes[1] === 0xfe) {
            return utf16le.decode(bytes.subarray(2)).replace(/\0+$/, "").trim();
        }
    }
    return (littleEndian ? utf16le : utf16be).decode(bytes).replace(/\0+$/, "").trim();
}

export function decodeAscii(bytes: Uint8Array): string {
    let out = "";
    for (let i = 0; i < bytes.length; i += 1) {
        const b = bytes[i];
        if (b === 0) break;
        out += b >= 32 && b <= 126 ? String.fromCharCode(b) : "?";
    }
    return out;
}

/** Formats a byte slice as lowercase hex. */
export function toHex(bytes: Uint8Array): string {
    let out = "";
    for (let i = 0; i < bytes.length; i += 1) {
        out += bytes[i].toString(16).padStart(2, "0");
    }
    return out;
}

/**
 * Random-access cached source over a Glint `Item`, enforcing a strict byte budget so broken
 * or multi-gigabyte media files never exhaust memory or stall folder columns.
 */
export class FileSource {
    readonly size: number;
    readonly #item: Item;
    readonly #budget: number;
    readonly #chunkSize: number;
    #readTotal = 0;
    #chunks = new Map<number, Uint8Array<ArrayBuffer>>();

    constructor(item: Item, options: { budget?: number; chunkSize?: number } = {}) {
        this.#item = item;
        this.size = item.size;
        this.#budget = options.budget ?? 16 * 1024 * 1024;
        this.#chunkSize = options.chunkSize ?? 64 * 1024;
    }

    get bytesRead(): number {
        return this.#readTotal;
    }

    /** Reads up to `length` bytes starting at `offset`, returning an empty buffer if out of bounds or over budget. */
    async read(offset: number, length: number): Promise<Uint8Array<ArrayBuffer>> {
        if (!Number.isFinite(offset) || !Number.isFinite(length) || offset < 0 || length <= 0 || offset >= this.size) {
            return new Uint8Array(0);
        }
        const want = Math.min(Math.floor(length), this.size - Math.floor(offset));
        const start = Math.floor(offset);
        if (want <= 0) return new Uint8Array(0);

        // Single-chunk fast path for small reads inside cached pages.
        const firstPage = Math.floor(start / this.#chunkSize);
        const lastPage = Math.floor((start + want - 1) / this.#chunkSize);
        if (lastPage - firstPage <= 4) {
            const pages: Uint8Array<ArrayBuffer>[] = [];
            for (let page = firstPage; page <= lastPage; page += 1) {
                const cached = await this.#loadPage(page);
                if (!cached) return new Uint8Array(0);
                pages.push(cached);
            }
            if (pages.length === 1) {
                const pageOffset = start - firstPage * this.#chunkSize;
                return pages[0].slice(pageOffset, pageOffset + want);
            }
            const out = new Uint8Array(want);
            let pos = 0;
            for (let i = 0; i < pages.length; i += 1) {
                const page = firstPage + i;
                const pageStart = page * this.#chunkSize;
                const from = Math.max(start, pageStart) - pageStart;
                const take = Math.min(pages[i].length - from, want - pos);
                if (take <= 0) break;
                out.set(pages[i].subarray(from, from + take), pos);
                pos += take;
            }
            return pos === want ? out : out.slice(0, pos);
        }

        // Direct bounded read for larger metadata atoms (e.g., moov / Tracks / Attachments).
        if (this.#readTotal + want > this.#budget) return new Uint8Array(0);
        this.#readTotal += want;
        return await this.#item.bytes(start, want);
    }

    async #loadPage(page: number): Promise<Uint8Array<ArrayBuffer> | null> {
        const hit = this.#chunks.get(page);
        if (hit) return hit;
        const offset = page * this.#chunkSize;
        if (offset >= this.size) return null;
        const length = Math.min(this.#chunkSize, this.size - offset);
        if (this.#readTotal + length > this.#budget) return null;
        this.#readTotal += length;
        const data = await this.#item.bytes(offset, length);
        // Keep cache bounded to 32 pages (~2 MB) to stay light on memory.
        if (this.#chunks.size >= 32) {
            const oldest = this.#chunks.keys().next().value;
            if (oldest !== undefined) this.#chunks.delete(oldest);
        }
        this.#chunks.set(page, data);
        return data;
    }
}

/** Bounds-checked sequential and random-access reader over an in-memory Uint8Array. */
export class SliceReader {
    readonly bytes: Uint8Array;
    readonly #view: DataView;
    offset = 0;

    constructor(bytes: Uint8Array, offset = 0) {
        this.bytes = bytes;
        this.#view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        this.offset = offset;
    }

    get length(): number {
        return this.bytes.length;
    }

    get remaining(): number {
        return Math.max(0, this.bytes.length - this.offset);
    }

    has(n: number): boolean {
        return n >= 0 && this.offset + n <= this.bytes.length;
    }

    skip(n: number): void {
        this.offset = Math.min(this.bytes.length, Math.max(0, this.offset + n));
    }

    seek(pos: number): void {
        this.offset = Math.min(this.bytes.length, Math.max(0, pos));
    }

    u8(): number {
        if (!this.has(1)) return 0;
        const v = this.#view.getUint8(this.offset);
        this.offset += 1;
        return v;
    }

    u16be(): number {
        if (!this.has(2)) return 0;
        const v = this.#view.getUint16(this.offset, false);
        this.offset += 2;
        return v;
    }

    u16le(): number {
        if (!this.has(2)) return 0;
        const v = this.#view.getUint16(this.offset, true);
        this.offset += 2;
        return v;
    }

    i16be(): number {
        if (!this.has(2)) return 0;
        const v = this.#view.getInt16(this.offset, false);
        this.offset += 2;
        return v;
    }

    u24be(): number {
        if (!this.has(3)) return 0;
        const v = (this.bytes[this.offset] << 16) | (this.bytes[this.offset + 1] << 8) | this.bytes[this.offset + 2];
        this.offset += 3;
        return v;
    }

    u32be(): number {
        if (!this.has(4)) return 0;
        const v = this.#view.getUint32(this.offset, false);
        this.offset += 4;
        return v;
    }

    u32le(): number {
        if (!this.has(4)) return 0;
        const v = this.#view.getUint32(this.offset, true);
        this.offset += 4;
        return v;
    }

    i32be(): number {
        if (!this.has(4)) return 0;
        const v = this.#view.getInt32(this.offset, false);
        this.offset += 4;
        return v;
    }

    u64be(): number {
        if (!this.has(8)) return 0;
        const hi = this.#view.getUint32(this.offset, false);
        const lo = this.#view.getUint32(this.offset + 4, false);
        this.offset += 8;
        return hi * 4294967296 + lo;
    }

    u64le(): number {
        if (!this.has(8)) return 0;
        const lo = this.#view.getUint32(this.offset, true);
        const hi = this.#view.getUint32(this.offset + 4, true);
        this.offset += 8;
        return hi * 4294967296 + lo;
    }

    f32be(): number {
        if (!this.has(4)) return 0;
        const v = this.#view.getFloat32(this.offset, false);
        this.offset += 4;
        return v;
    }

    f64be(): number {
        if (!this.has(8)) return 0;
        const v = this.#view.getFloat64(this.offset, false);
        this.offset += 8;
        return v;
    }

    /** IEEE 754 80-bit big-endian extended float (used by AIFF sample rates). */
    f80be(): number {
        if (!this.has(10)) return 0;
        const expRaw = this.u16be();
        const hi = this.u32be();
        const lo = this.u32be();
        const sign = (expRaw & 0x8000) !== 0 ? -1 : 1;
        const exp = expRaw & 0x7fff;
        if (exp === 0 && hi === 0 && lo === 0) return 0;
        if (exp === 0x7fff) return 0;
        const mantissa = hi * 4294967296 + lo;
        return sign * mantissa * 2 ** (exp - 16383 - 63);
    }

    slice(length: number): Uint8Array {
        const take = Math.min(Math.max(0, length), this.remaining);
        const out = this.bytes.subarray(this.offset, this.offset + take);
        this.offset += take;
        return out;
    }

    fourcc(): string {
        const b = this.slice(4);
        let out = "";
        for (let i = 0; i < b.length; i += 1) out += String.fromCharCode(b[i]);
        return out;
    }

    ascii(length: number): string {
        return decodeAscii(this.slice(length));
    }

    utf8(length: number): string {
        return decodeUtf8(this.slice(length));
    }
}

/** MSB-first bitstream reader supporting arbitrary bit widths and Exp-Golomb decoding. */
export class BitReader {
    readonly #bytes: Uint8Array;
    #bitPos = 0;

    constructor(bytes: Uint8Array, startByte = 0) {
        this.#bytes = bytes;
        this.#bitPos = startByte * 8;
    }

    get bitsRemaining(): number {
        return Math.max(0, this.#bytes.length * 8 - this.#bitPos);
    }

    skip(bits: number): void {
        this.#bitPos = Math.min(this.#bytes.length * 8, this.#bitPos + Math.max(0, bits));
    }

    read(bits: number): number {
        if (bits <= 0 || bits > 32 || this.#bitPos + bits > this.#bytes.length * 8) return 0;
        let value = 0;
        for (let i = 0; i < bits; i += 1) {
            const byteIdx = this.#bitPos >> 3;
            const bitIdx = 7 - (this.#bitPos & 7);
            value = value * 2 + ((this.#bytes[byteIdx] >> bitIdx) & 1);
            this.#bitPos += 1;
        }
        return value;
    }

    flag(): boolean {
        return this.read(1) === 1;
    }

    /** Unsigned Exp-Golomb coded integer (H.264 / HEVC SPS). */
    ue(): number {
        let zeros = 0;
        while (this.bitsRemaining > 0 && this.read(1) === 0 && zeros < 31) {
            zeros += 1;
        }
        if (zeros === 0) return 0;
        if (zeros >= 31 || this.bitsRemaining < zeros) return 0;
        return (1 << zeros) - 1 + this.read(zeros);
    }

    /** Signed Exp-Golomb coded integer (H.264 / HEVC SPS). */
    se(): number {
        const code = this.ue();
        return code % 2 === 1 ? (code + 1) / 2 : -(code / 2);
    }
}

/** Removes H.264/HEVC NAL emulation prevention bytes (0x00 0x00 0x03 -> 0x00 0x00). */
export function stripEmulationPrevention(nal: Uint8Array): Uint8Array {
    const out = new Uint8Array(nal.length);
    let j = 0;
    let zeros = 0;
    for (let i = 0; i < nal.length; i += 1) {
        const b = nal[i];
        if (zeros === 2 && b === 3) {
            zeros = 0;
            continue;
        }
        out[j] = b;
        j += 1;
        zeros = b === 0 ? zeros + 1 : 0;
    }
    return out.subarray(0, j);
}
