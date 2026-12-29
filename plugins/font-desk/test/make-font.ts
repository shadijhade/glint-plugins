// Minimal, spec-compliant binary builders for TTF, OTF (CFF), TTC, and WOFF 1.0 test fixtures.

export interface FakeFontOptions {
    family?: string;
    subfamily?: string;
    weight?: number;
    isItalic?: boolean;
    isMonospace?: boolean;
    foundry?: string;
    designer?: string;
    version?: string;
    copyright?: string;
    licenseText?: string;
    licenseUrl?: string;
    panoseSerif?: number;
    axes?: readonly { tag: string; name: string; min: number; def: number; max: number }[];
    features?: readonly string[];
    includeArabic?: boolean;
    includeCyrillic?: boolean;
    paddingBytes?: number;
}

class BinWriter {
    private chunks: Uint8Array[] = [];
    private total = 0;

    get length(): number {
        return this.total;
    }

    bytes(arr: Uint8Array): this {
        this.chunks.push(arr);
        this.total += arr.byteLength;
        return this;
    }

    u8(v: number): this {
        return this.bytes(new Uint8Array([v & 0xff]));
    }

    u16(v: number): this {
        return this.bytes(new Uint8Array([(v >>> 8) & 0xff, v & 0xff]));
    }

    i16(v: number): this {
        return this.u16(v < 0 ? v + 0x10000 : v);
    }

    u32(v: number): this {
        return this.bytes(new Uint8Array([(v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff]));
    }

    i32(v: number): this {
        return this.u32(v >>> 0);
    }

    tag(text: string): this {
        const out = new Uint8Array(4);
        for (let i = 0; i < 4; i += 1) out[i] = text.charCodeAt(i) & 0x7f;
        return this.bytes(out);
    }

    fixed(val: number): this {
        return this.i32(Math.round(val * 65536));
    }

    pad(align: number): this {
        const rem = this.total % align;
        if (rem !== 0) this.bytes(new Uint8Array(align - rem));
        return this;
    }

    toUint8Array(): Uint8Array {
        const out = new Uint8Array(this.total);
        let at = 0;
        for (const c of this.chunks) {
            out.set(c, at);
            at += c.byteLength;
        }
        return out;
    }
}

function encodeUtf16Be(text: string): Uint8Array {
    const out = new Uint8Array(text.length * 2);
    for (let i = 0; i < text.length; i += 1) {
        const code = text.charCodeAt(i);
        out[i * 2] = (code >>> 8) & 0xff;
        out[i * 2 + 1] = code & 0xff;
    }
    return out;
}

function buildSimpleGlyph(contours: readonly (readonly [number, number, boolean][])[]): Uint8Array {
    const w = new BinWriter();
    let xMin = Infinity;
    let yMin = Infinity;
    let xMax = -Infinity;
    let yMax = -Infinity;
    for (const c of contours) {
        for (const [x, y] of c) {
            if (x < xMin) xMin = x;
            if (y < yMin) yMin = y;
            if (x > xMax) xMax = x;
            if (y > yMax) yMax = y;
        }
    }
    w.i16(contours.length).i16(xMin).i16(yMin).i16(xMax).i16(yMax);

    let ptCount = 0;
    for (const c of contours) {
        ptCount += c.length;
        w.u16(ptCount - 1);
    }
    w.u16(0); // instructionLength

    const pts = contours.flat();
    for (const [, , onCurve] of pts) w.u8(onCurve ? 1 : 0);
    let prevX = 0;
    for (const [x] of pts) {
        w.i16(x - prevX);
        prevX = x;
    }
    let prevY = 0;
    for (const [, y] of pts) {
        w.i16(y - prevY);
        prevY = y;
    }
    return w.pad(2).toUint8Array();
}

function buildCompositeGlyph(baseGid: number, accentGid: number): Uint8Array {
    const w = new BinWriter();
    w.i16(-1).i16(60).i16(0).i16(580).i16(900);
    // Component 1: baseGid at (0, 0)
    w.u16(0x0023).u16(baseGid).i16(0).i16(0);
    // Component 2: accentGid scaled 0.25 at (180, 740)
    w.u16(0x000b).u16(accentGid).i16(180).i16(740).i16(0x1000);
    return w.pad(2).toUint8Array();
}

function buildCmapFormat4(mappings: ReadonlyMap<number, number>): Uint8Array {
    const sorted = [...mappings.entries()].filter(([cp]) => cp <= 0xffff).sort((a, b) => a[0] - b[0]);
    const segments: { start: number; end: number; delta: number }[] = [];
    for (const [cp, gid] of sorted) {
        const delta = (gid - cp) & 0xffff;
        const last = segments.at(-1);
        if (last && cp === last.end + 1 && delta === last.delta) {
            last.end = cp;
        } else {
            segments.push({ start: cp, end: cp, delta });
        }
    }
    segments.push({ start: 0xffff, end: 0xffff, delta: 1 });

    const segCount = segments.length;
    const segCountX2 = segCount * 2;
    let searchRange = 2;
    let entrySelector = 0;
    while (searchRange * 2 <= segCountX2) {
        searchRange *= 2;
        entrySelector += 1;
    }
    const rangeShift = segCountX2 - searchRange;

    const sub = new BinWriter();
    sub.u16(4).u16(16 + segCount * 8).u16(0);
    sub.u16(segCountX2).u16(searchRange).u16(entrySelector).u16(rangeShift);
    for (const s of segments) sub.u16(s.end);
    sub.u16(0); // reservedPad
    for (const s of segments) sub.u16(s.start);
    for (const s of segments) sub.u16(s.delta);
    for (let i = 0; i < segCount; i += 1) sub.u16(0);
    const subBytes = sub.toUint8Array();

    const w = new BinWriter();
    w.u16(0).u16(1); // version 0, 1 subtable
    w.u16(3).u16(1).u32(12); // platform 3, encoding 1, offset 12
    w.bytes(subBytes);
    return w.toUint8Array();
}

function buildNameTable(records: readonly [number, string][]): Uint8Array {
    const filtered = records.filter(([, text]) => text.length > 0);
    const encoded = filtered.map(([id, text]) => ({ id, data: encodeUtf16Be(text) }));
    const stringOffset = 6 + encoded.length * 12;

    const w = new BinWriter();
    w.u16(0).u16(encoded.length).u16(stringOffset);
    let at = 0;
    for (const rec of encoded) {
        w.u16(3).u16(1).u16(0x0409).u16(rec.id).u16(rec.data.byteLength).u16(at);
        at += rec.data.byteLength;
    }
    for (const rec of encoded) w.bytes(rec.data);
    return w.toUint8Array();
}

function buildFvarTable(
    axes: readonly { tag: string; name: string; min: number; def: number; max: number }[],
): Uint8Array {
    const w = new BinWriter();
    w.u16(1).u16(0).u16(16).u16(2);
    w.u16(axes.length).u16(20).u16(0).u16(0);
    axes.forEach((axis, idx) => {
        w.tag(axis.tag).fixed(axis.min).fixed(axis.def).fixed(axis.max).u16(0).u16(256 + idx);
    });
    return w.toUint8Array();
}

function buildGsubTable(features: readonly string[]): Uint8Array {
    const w = new BinWriter();
    w.u16(1).u16(0).u16(0).u16(10).u16(0); // FeatureList at offset 10
    w.u16(features.length);
    for (const tag of features) w.tag(tag).u16(0);
    return w.toUint8Array();
}

function assembleSfnt(sfntVersion: number, tableMap: Record<string, Uint8Array>): Uint8Array {
    const tags = Object.keys(tableMap).sort();
    const numTables = tags.length;
    let searchRange = 16;
    let entrySelector = 0;
    while (searchRange * 2 <= numTables * 16) {
        searchRange *= 2;
        entrySelector += 1;
    }
    const rangeShift = numTables * 16 - searchRange;

    const headerSize = 12 + numTables * 16;
    const offsets: number[] = [];
    let cursor = headerSize;
    for (const tag of tags) {
        offsets.push(cursor);
        const len = tableMap[tag].byteLength;
        cursor += (len + 3) & ~3;
    }

    const w = new BinWriter();
    w.u32(sfntVersion).u16(numTables).u16(searchRange).u16(entrySelector).u16(rangeShift);
    tags.forEach((tag, idx) => {
        w.tag(tag).u32(0).u32(offsets[idx]).u32(tableMap[tag].byteLength);
    });
    for (const tag of tags) {
        w.bytes(tableMap[tag]).pad(4);
    }
    return w.toUint8Array();
}

function buildSharedTables(opts: FakeFontOptions, numGlyphs: number, isOtf: boolean): Record<string, Uint8Array> {
    const family = opts.family ?? "Aurora Sans";
    const subfamily = opts.subfamily ?? "Regular";
    const weight = opts.weight ?? 400;
    const isItalic = opts.isItalic ?? false;
    const isMono = opts.isMonospace ?? false;

    const head = new BinWriter();
    head.u32(0x00010000).u32(0x00010000).u32(0).u32(0x5f0f3cf5);
    head.u16(0).u16(1000); // unitsPerEm = 1000
    head.u32(0).u32(0).u32(0).u32(0); // created + modified
    head.i16(50).i16(-180).i16(620).i16(780); // bbox
    head.u16((weight >= 700 ? 1 : 0) | (isItalic ? 2 : 0)); // macStyle
    head.u16(8).i16(2).i16(0).i16(0); // indexToLocFormat = 0 (short)

    const hhea = new BinWriter();
    hhea.u32(0x00010000).i16(800).i16(-200).i16(100);
    hhea.u16(650).i16(40).i16(40).i16(600);
    hhea.i16(1).i16(0).i16(0);
    hhea.i16(0).i16(0).i16(0).i16(0).i16(0);
    hhea.u16(numGlyphs);

    const hmtx = new BinWriter();
    const widths = [600, isMono ? 600 : 300, isMono ? 600 : 650, isMono ? 600 : 540, isMono ? 600 : 560, 600, 650];
    for (let i = 0; i < numGlyphs; i += 1) {
        hmtx.u16(widths[i] ?? 600).i16(40);
    }

    const maxp = new BinWriter();
    if (isOtf) {
        maxp.u32(0x00005000).u16(numGlyphs);
    } else {
        maxp.u32(0x00010000).u16(numGlyphs);
        for (let i = 0; i < 13; i += 1) maxp.u16(0);
    }

    const os2 = new BinWriter();
    os2.u16(4).i16(580).u16(weight).u16(5).u16(0);
    for (let i = 0; i < 11; i += 1) os2.i16(0); // sub/super/strike
    os2.i16(0); // sFamilyClass
    // PANOSE (10 bytes): familyType=2 (Latin Text), serifStyle, weight, proportion (9=mono)
    os2.u8(2).u8(opts.panoseSerif ?? 11).u8(5).u8(isMono ? 9 : 3);
    os2.u8(0).u8(0).u8(0).u8(0).u8(0).u8(0);
    os2.u32(0).u32(0).u32(0).u32(0); // ulUnicodeRange
    os2.tag("GLNT");
    os2.u16((isItalic ? 1 : 0) | (weight >= 700 ? 0x20 : 0) | (weight === 400 && !isItalic ? 0x40 : 0));
    os2.u16(0x20).u16(0x7e);
    os2.i16(800).i16(-200).i16(100); // sTypo
    os2.u16(820).u16(220); // usWin
    os2.u32(1).u32(0); // ulCodePageRange
    os2.i16(520).i16(720).u16(0).u16(0x20).u16(0);

    const post = new BinWriter();
    post.u32(0x00030000).fixed(isItalic ? -11 : 0).i16(-100).i16(50);
    post.u32(isMono ? 1 : 0).u32(0).u32(0).u32(0).u32(0);

    const nameRecords: [number, string][] = [
        [0, opts.copyright ?? `Copyright 2026 ${opts.foundry ?? "Aurora Foundry"}`],
        [1, family],
        [2, subfamily],
        [4, `${family} ${subfamily}`],
        [5, opts.version ?? "Version 2.100"],
        [6, `${family.replaceAll(" ", "")}-${subfamily.replaceAll(" ", "")}`],
        [8, opts.foundry ?? "Aurora Foundry"],
        [9, opts.designer ?? "Ada Lovelace"],
        [13, opts.licenseText ?? "This Font Software is licensed under the SIL Open Font License, Version 1.1."],
        [14, opts.licenseUrl ?? "https://scripts.sil.org/OFL"],
        [16, family],
        [17, subfamily],
    ];
    if (opts.axes) {
        opts.axes.forEach((axis, idx) => nameRecords.push([256 + idx, axis.name]));
    }

    const mappings = new Map<number, number>();
    mappings.set(0x20, 1);
    for (let cp = 0x21; cp <= 0x7e; cp += 1) {
        if (cp === 0x41) mappings.set(cp, 2); // 'A'
        else if (cp === 0x61) mappings.set(cp, 3); // 'a'
        else if (cp === 0x67) mappings.set(cp, 4); // 'g'
        else if (cp === 0x30) mappings.set(cp, 5); // '0'
        else mappings.set(cp, cp >= 0x41 && cp <= 0x5a ? 2 : 3);
    }
    if (numGlyphs > 6) mappings.set(0x00c1, 6); // 'Á' composite
    if (opts.includeArabic) {
        for (let cp = 0x0627; cp <= 0x063a; cp += 1) mappings.set(cp, 2);
    }
    if (opts.includeCyrillic) {
        for (let cp = 0x0410; cp <= 0x042f; cp += 1) mappings.set(cp, 2);
    }

    const tables: Record<string, Uint8Array> = {
        "OS/2": os2.toUint8Array(),
        cmap: buildCmapFormat4(mappings),
        head: head.toUint8Array(),
        hhea: hhea.toUint8Array(),
        hmtx: hmtx.toUint8Array(),
        maxp: maxp.toUint8Array(),
        name: buildNameTable(nameRecords),
        post: post.toUint8Array(),
    };
    if (opts.axes && opts.axes.length > 0) tables.fvar = buildFvarTable(opts.axes);
    if (opts.features && opts.features.length > 0) tables.GSUB = buildGsubTable(opts.features);
    if (opts.paddingBytes && opts.paddingBytes > 0) tables.JUNK = new Uint8Array(opts.paddingBytes);
    return tables;
}

/** Builds a valid TrueType (.ttf) font binary with real simple + composite glyph outlines. */
export function makeTtf(opts: FakeFontOptions = {}): Uint8Array {
    const glyphs: Uint8Array[] = [
        // 0: .notdef box
        buildSimpleGlyph([[[80, 0, true], [80, 700, true], [520, 700, true], [520, 0, true]]]),
        // 1: space (empty)
        new Uint8Array(0),
        // 2: 'A' (outer triangle + inner crossbar hole)
        buildSimpleGlyph([
            [[60, 0, true], [320, 720, true], [580, 0, true], [480, 0, true], [420, 200, true], [220, 200, true], [160, 0, true]],
            [[250, 290, true], [390, 290, true], [320, 520, true]],
        ]),
        // 3: 'a' (with off-curve quadratic points to exercise midpoint curves)
        buildSimpleGlyph([
            [[100, 260, false], [100, 520, false], [440, 520, false], [440, 0, true], [100, 0, false]],
        ]),
        // 4: 'g'
        buildSimpleGlyph([[[90, -160, true], [90, 500, true], [460, 500, true], [460, -160, true]]]),
        // 5: '0'
        buildSimpleGlyph([[[100, 0, true], [100, 700, true], [500, 700, true], [500, 0, true]]]),
        // 6: 'Á' composite (base 'A' + scaled accent)
        buildCompositeGlyph(2, 0),
    ];

    const glyf = new BinWriter();
    const loca = new BinWriter();
    for (const g of glyphs) {
        loca.u16(glyf.length / 2);
        glyf.bytes(g);
    }
    loca.u16(glyf.length / 2);

    const tables = buildSharedTables(opts, glyphs.length, false);
    tables.glyf = glyf.toUint8Array();
    tables.loca = loca.toUint8Array();
    return assembleSfnt(0x00010000, tables);
}

function encodeCffIndex(items: readonly Uint8Array[]): Uint8Array {
    if (items.length === 0) return new Uint8Array([0, 0]);
    const w = new BinWriter();
    w.u16(items.length).u8(2); // offSize = 2
    let off = 1;
    w.u16(off);
    for (const item of items) {
        off += item.byteLength;
        w.u16(off);
    }
    for (const item of items) w.bytes(item);
    return w.toUint8Array();
}

function pushCffInt(w: BinWriter, val: number): void {
    w.u8(28).i16(val);
}

function buildCharstring(ops: readonly { kind: "M" | "L" | "C"; args: readonly number[] }[]): Uint8Array {
    const w = new BinWriter();
    for (const op of ops) {
        for (const a of op.args) pushCffInt(w, a);
        if (op.kind === "M") w.u8(21); // rmoveto
        else if (op.kind === "L") w.u8(5); // rlineto
        else w.u8(8); // rrcurveto
    }
    w.u8(14); // endchar
    return w.toUint8Array();
}

/** Builds a valid OpenType CFF (.otf) font binary with Type 2 cubic Bézier CharStrings. */
export function makeOtf(opts: FakeFontOptions = {}): Uint8Array {
    const nameIndex = encodeCffIndex([new TextEncoder().encode("AuroraOTF")]);
    const stringIndex = encodeCffIndex([]);
    const globalSubrIndex = encodeCffIndex([]);

    // Top DICT has fixed length: 5-byte int32 + 1-byte op(17) = 6 bytes -> Top DICT INDEX is 13 bytes.
    const topDictIndexLen = 2 + 1 + 4 + 6;
    const charStringsOffset = 4 + nameIndex.byteLength + topDictIndexLen + stringIndex.byteLength + globalSubrIndex.byteLength;

    const topDict = new BinWriter();
    topDict.u8(29).i32(charStringsOffset).u8(17); // CharStrings offset
    const topDictIndex = encodeCffIndex([topDict.toUint8Array()]);

    const rectCs = buildCharstring([
        { kind: "M", args: [100, 0] },
        { kind: "L", args: [0, 700] },
        { kind: "L", args: [400, 0] },
        { kind: "L", args: [0, -700] },
    ]);
    const curvedCs = buildCharstring([
        { kind: "M", args: [80, 0] },
        { kind: "C", args: [0, 320, 140, 700, 260, 700] },
        { kind: "C", args: [120, 0, 260, -380, 260, -700] },
    ]);
    const emptyCs = buildCharstring([]);

    const charStrings = encodeCffIndex([rectCs, emptyCs, curvedCs, curvedCs, rectCs, rectCs]);

    const cff = new BinWriter();
    cff.u8(1).u8(0).u8(4).u8(1); // CFF v1 header
    cff.bytes(nameIndex).bytes(topDictIndex).bytes(stringIndex).bytes(globalSubrIndex).bytes(charStrings);

    const tables = buildSharedTables(opts, 6, true);
    tables["CFF "] = cff.toUint8Array();
    return assembleSfnt(0x4f54544f, tables); // 'OTTO'
}

/** Packs two or more SFNT fonts into a valid TrueType Collection (.ttc). */
export function makeTtc(sfnts: readonly Uint8Array[]): Uint8Array {
    const headerSize = 12 + sfnts.length * 4;
    const faceOffsets: number[] = [];
    let cursor = headerSize;
    for (const s of sfnts) {
        faceOffsets.push(cursor);
        cursor += (s.byteLength + 3) & ~3;
    }

    const w = new BinWriter();
    w.tag("ttcf").u32(0x00010000).u32(sfnts.length);
    for (const off of faceOffsets) w.u32(off);

    sfnts.forEach((raw, idx) => {
        // Relocate each face's table offsets relative to the TTC start.
        const copy = new Uint8Array(raw);
        const view = new DataView(copy.buffer, copy.byteOffset, copy.byteLength);
        const numTables = view.getUint16(4, false);
        const base = faceOffsets[idx];
        for (let i = 0; i < numTables; i += 1) {
            const at = 12 + i * 16 + 8;
            view.setUint32(at, view.getUint32(at, false) + base, false);
        }
        w.bytes(copy).pad(4);
    });
    return w.toUint8Array();
}

async function zlibDeflate(bytes: Uint8Array): Promise<Uint8Array> {
    const stream = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer])
        .stream()
        .pipeThrough(new CompressionStream("deflate"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Wraps an SFNT font binary into a valid WOFF 1.0 (.woff) file using zlib compression. */
export async function makeWoff(sfnt: Uint8Array): Promise<Uint8Array> {
    const view = new DataView(sfnt.buffer, sfnt.byteOffset, sfnt.byteLength);
    const flavor = view.getUint32(0, false);
    const numTables = view.getUint16(4, false);

    const entries: { tag: Uint8Array; orig: Uint8Array; stored: Uint8Array }[] = [];
    for (let i = 0; i < numTables; i += 1) {
        const at = 12 + i * 16;
        const tag = sfnt.subarray(at, at + 4);
        const off = view.getUint32(at + 8, false);
        const len = view.getUint32(at + 12, false);
        const orig = sfnt.subarray(off, off + len);
        const deflated = await zlibDeflate(orig);
        entries.push({ tag, orig, stored: deflated.byteLength < orig.byteLength ? deflated : orig });
    }

    const dirEnd = 44 + entries.length * 20;
    const offsets: number[] = [];
    let cursor = dirEnd;
    for (const e of entries) {
        offsets.push(cursor);
        cursor += (e.stored.byteLength + 3) & ~3;
    }

    const w = new BinWriter();
    w.tag("wOFF").u32(flavor).u32(cursor).u16(entries.length).u16(0);
    w.u32(sfnt.byteLength).u16(1).u16(0);
    w.u32(0).u32(0).u32(0).u32(0).u32(0); // meta + priv = 0

    entries.forEach((e, idx) => {
        w.bytes(e.tag).u32(offsets[idx]).u32(e.stored.byteLength).u32(e.orig.byteLength).u32(0);
    });
    for (const e of entries) w.bytes(e.stored).pad(4);
    return w.toUint8Array();
}
