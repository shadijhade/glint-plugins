// What the bytes of a stream are packed with, and how they are unpacked. What packs only pictures (JPEG, fax and the like)
// stays as it is.

import { inflate } from "glint";
import { gathered, toBytes, type Bytes } from "./bytes.ts";
import { lzwUnpacked } from "./lzw.ts";
import { dictOf, dictWith, isName, nameOf, numberIn, resolved, streamOf, type Dict, type Stream } from "./values.ts";

/** One of the filters of a stream. */
export interface Filter {
    readonly name: string;
    /** What else there is to know, such as how a row of a picture was calculated from the one above it. */
    readonly options?: Dict;
}

/** The most bytes that are unpacked of a stream. A small file can hold more than there is memory for. */
const MOST = 256 << 20;

/**
 * Whether there can be more than these `bytes` of a filter. What is made of them would look as if it were all. Flate
 * stops before the block that would go too far, which can have 65,535 bytes.
 */
export const isCutOff = (bytes: Bytes) => bytes.length > MOST - 65_536;

/** The filter that packs best what isn't a picture. */
const BEST = "FlateDecode";

/** What undoes each filter. It gives nothing when that can't be done with these options. */
const UNDOES: Record<string, (bytes: Bytes, options?: Dict) => Promise<Bytes | undefined>> = {
    FlateDecode: async (bytes, options) => withoutPrediction(inflated(bytes), options),
    LZWDecode: async (bytes, options) => {
        const early = (await numberIn(options, "EarlyChange")) ?? 1;
        return withoutPrediction(lzwUnpacked(bytes, early, MOST), options);
    },
    ASCIIHexDecode: async (bytes) => fromHex(bytes),
    ASCII85Decode: async (bytes) => fromAscii85(bytes),
    RunLengthDecode: async (bytes) => fromRuns(bytes),
    // The file's own lock, which is open when the bytes come here.
    Crypt: async (bytes) => bytes,
};

/** The short names that are meant for pictures inside a page. Some programs use them everywhere. */
const SHORT: Record<string, string> = {
    Fl: "FlateDecode",
    LZW: "LZWDecode",
    AHx: "ASCIIHexDecode",
    A85: "ASCII85Decode",
    RL: "RunLengthDecode",
    DCT: "DCTDecode",
    CCF: "CCITTFaxDecode",
};

/** The filters of a stream, in the order in which they are undone. */
export async function filtersOf(dict: Dict): Promise<Filter[]> {
    const named = await resolved(dict.get("Filter"));
    const options = await resolved(dict.get("DecodeParms"));
    const names = await Promise.all((Array.isArray(named) ? named : [named]).map(resolved));
    return Promise.all(
        names.filter(isName).map(async ({ name }, at) => ({
            name: SHORT[name] ?? name,
            options: await dictOf(Array.isArray(options) ? options[at] : options),
        })),
    );
}

/**
 * What is in `stream`, and the filters that are `left` of it: the first that can't be undone, or that it `keeps`, and
 * those behind it.
 */
export async function unpack(stream: Stream, keeps?: string): Promise<{ bytes: Bytes; left: Filter[] }> {
    let bytes = await gathered(stream.parts());
    const filters = await filtersOf(stream.dict);
    for (const [at, { name, options }] of filters.entries()) {
        const isLeft = name === keeps || (at > 0 && isCutOff(bytes));
        const undone = isLeft ? undefined : await UNDOES[name]?.(bytes, options);
        if (!undone) return { bytes, left: filters.slice(at) };
        bytes = undone;
    }
    return { bytes, left: [] };
}

/** What is in `stream`, when nothing is left of its filters. */
export async function unpacked(stream: Stream): Promise<Bytes | undefined> {
    const { bytes, left } = await unpack(stream);
    return left.length ? undefined : bytes;
}

/**
 * `stream` in a better way, for one that isn't packed at all, or as it was usual before there was Flate, or written with
 * the letters of a text. There is nothing when it is packed well already.
 */
export async function repacked(stream: Stream): Promise<Stream | undefined> {
    const [first] = await filtersOf(stream.dict);
    if (first && (first.name === BEST || !UNDOES[first.name])) return undefined;
    const { bytes, left } = await unpack(stream, BEST);
    if (isCutOff(bytes)) return undefined;
    const filters = dictWith({
        Filter: left.length ? left.map(({ name }) => nameOf(name)) : null,
        DecodeParms: left.length ? left.map(({ options }) => options ?? null) : null,
    });
    const dict = new Map([...stream.dict, ...filters]);
    const better = left.length ? streamOf(dict, bytes) : await packed(dict, bytes);
    return (await better.size()) < (await stream.size()) ? better : undefined;
}

/** `bytes` as a stream that is packed, if that makes it smaller. */
export async function packed(dict: Dict, bytes: Bytes): Promise<Stream> {
    const packedBytes = await deflated(bytes);
    if (packedBytes.length >= bytes.length) return streamOf(dict, bytes);
    return streamOf(new Map([...dict, ["Filter", nameOf("FlateDecode")]]), packedBytes);
}

export async function deflated(bytes: Bytes): Promise<Bytes> {
    const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** What was deflated. Of a stream that is broken or cut off, it is what comes before that. */
export function inflated(bytes: Bytes): Bytes {
    // Without the two bytes before the data and the sum behind it, as many a program gets those wrong.
    return inflate(bytes.subarray(2), { format: "raw", most: MOST }).bytes;
}

/** Undoes that each value was written as the difference to those beside or above it, which packs better. */
async function withoutPrediction(bytes: Bytes, options?: Dict): Promise<Bytes | undefined> {
    const predictor = (await numberIn(options, "Predictor")) ?? 1;
    if (predictor < 2) return bytes;
    const colors = (await numberIn(options, "Colors")) ?? 1;
    const bits = (await numberIn(options, "BitsPerComponent")) ?? 8;
    const columns = (await numberIn(options, "Columns")) ?? 1;
    const width = Math.ceil((colors * bits * columns) / 8);
    if (!(width > 0) || isCutOff(bytes)) return undefined;
    if (predictor >= 10) return withoutPngFilters(bytes, width, Math.ceil((colors * bits) / 8));
    // The way of TIFF. With any other size of the values nobody has seen it in a PDF.
    if (bits !== 8) return undefined;
    const plain = bytes.slice();
    for (let at = 0; at < plain.length; at += 1) if (at % width >= colors) plain[at] += plain[at - colors];
    return plain;
}

/** Undoes the filters of PNG: before each row there is the number of the one that it has. */
export function withoutPngFilters(bytes: Bytes, width: number, pixel: number): Bytes {
    const rows = Math.ceil(bytes.length / (width + 1));
    const plain = new Uint8Array(Math.max(0, bytes.length - rows));
    for (let row = 0; row < rows; row += 1) {
        const from = row * (width + 1);
        const filter = bytes[from];
        const at = row * width;
        for (let column = 0; column < width && from + 1 + column < bytes.length; column += 1) {
            const left = column >= pixel ? plain[at + column - pixel] : 0;
            const above = row ? plain[at + column - width] : 0;
            const corner = row && column >= pixel ? plain[at + column - width - pixel] : 0;
            plain[at + column] = bytes[from + 1 + column] + predicted(filter, left, above, corner);
        }
    }
    return plain;
}

/** The opposite: `plain` with the filter for each row that `filters` has, and its number before the row. */
export function withPngFilters(plain: Bytes, width: number, pixel: number, filters: Bytes): Bytes {
    const bytes = new Uint8Array(plain.length + filters.length);
    for (const [row, filter] of filters.entries()) {
        const at = row * width;
        const to = row * (width + 1);
        bytes[to] = filter;
        for (let column = 0; column < width; column += 1) {
            const left = column >= pixel ? plain[at + column - pixel] : 0;
            const above = row ? plain[at + column - width] : 0;
            const corner = row && column >= pixel ? plain[at + column - width - pixel] : 0;
            bytes[to + 1 + column] = plain[at + column] - predicted(filter, left, above, corner);
        }
    }
    return bytes;
}

/** What a filter of PNG takes a value for, by those to its left, above it, and above that to the left. */
function predicted(filter: number, left: number, above: number, corner: number): number {
    switch (filter) {
        case 1:
            return left;
        case 2:
            return above;
        case 3:
            return (left + above) >> 1;
        case 4: {
            const [toLeft, toAbove] = [Math.abs(above - corner), Math.abs(left - corner)];
            const toCorner = Math.abs(left + above - 2 * corner);
            if (toLeft <= toAbove && toLeft <= toCorner) return left;
            return toAbove <= toCorner ? above : corner;
        }
        default:
            return 0;
    }
}

/** The bytes up to the first `sign`, or all of them. */
function upTo(sign: string, bytes: Bytes): Bytes {
    const end = bytes.indexOf(sign.charCodeAt(0));
    return end < 0 ? bytes : bytes.subarray(0, end);
}

/** Undoes that each byte is two digits. The last one can be missing. It is 0 then. */
function fromHex(bytes: Bytes): Bytes {
    const plain = new Uint8Array(Math.ceil(bytes.length / 2));
    let count = 0;
    for (const byte of upTo(">", bytes)) {
        const digit = parseInt(String.fromCharCode(byte), 16);
        if (Number.isNaN(digit)) continue;
        plain[count >> 1] += count % 2 ? digit : digit * 16;
        count += 1;
    }
    return plain.subarray(0, Math.ceil(count / 2));
}

const [FIRST, LAST, ZEROS] = toBytes("!uz");

/** Undoes that each four bytes are five characters from `!` to `u`, or a single `z` when they are all 0. */
function fromAscii85(bytes: Bytes): Bytes {
    const text = upTo("~", bytes);
    const zeros = text.reduce((count, byte) => (byte === ZEROS ? count + 1 : count), 0);
    const plain = new DataView(new ArrayBuffer(Math.min((zeros + Math.ceil(text.length / 5)) * 4, MOST)));
    let [have, number, count] = [0, 0, 0];
    function take(digit: number) {
        number = number * 85 + digit;
        count += 1;
        if (count < 5) return;
        plain.setUint32(have, number);
        [have, number, count] = [have + 4, 0, 0];
    }
    for (const byte of text) {
        if (have === plain.byteLength) break;
        if (byte === ZEROS) for (let left = 5; left > 0; left -= 1) take(0);
        else if (byte >= FIRST && byte <= LAST) take(byte - FIRST);
    }
    // The last five can be fewer. It is as if `u` came behind them, which gives so many bytes too many.
    const missing = count && have < plain.byteLength ? 5 - count : 0;
    for (let left = missing; left > 0; left -= 1) take(LAST - FIRST);
    return new Uint8Array(plain.buffer, 0, have - missing);
}

/** Undoes runs: a length, and behind it either so many bytes or a single one that is there so many times. */
function fromRuns(bytes: Bytes): Bytes {
    const plain = new Uint8Array(runsIn(bytes).reduce((sum, { length }) => sum + length, 0));
    let have = 0;
    for (const { at, length, isOne } of runsIn(bytes)) {
        if (isOne) plain.fill(bytes[at], have, have + length);
        else plain.set(bytes.subarray(at, at + length), have);
        have += length;
    }
    return plain;
}

/** Where the bytes of each run are, how many it becomes, and whether that is one byte again and again. */
function* runsIn(bytes: Bytes): Generator<{ at: number; length: number; isOne: boolean }> {
    let left = MOST;
    for (let at = 0; at < bytes.length && bytes[at] !== 128 && left > 0;) {
        const isOne = bytes[at] > 128;
        const length = isOne ? 257 - bytes[at] : Math.min(bytes[at] + 1, bytes.length - at - 1);
        yield { at: at + 1, length: Math.min(length, left), isOne };
        left -= length;
        at += isOne ? 2 : length + 1;
    }
}
