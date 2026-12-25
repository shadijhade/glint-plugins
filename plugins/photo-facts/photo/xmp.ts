// XMP: what a photo says of itself as XML. Programs write it, and some phones, beside EXIF or in its place.

import { latin, textOf, toBytes, type Bytes } from "./bytes.ts";
import type { Source } from "./source.ts";

/** Something that a photo says. */
export interface Property {
    /** Its name, as `dc:title`. One that is a part of others has theirs before it: `xmpMM:History/stEvt:when`. */
    readonly name: string;
    /** Its text, or those of a list. There are none when it has only other properties in it. */
    readonly values: readonly string[];
}

/** One that XMP says. */
export interface XmpProperty extends Property {
    /** Where all of it stands in the file, and where the first of its texts does. */
    readonly at: number;
    readonly length: number;
    readonly valueAt: number;
}

/** An element that isn't closed yet. */
interface Open {
    /** As it stands in the file. */
    readonly tag: string;
    readonly at: number;
    /** The property that it is, or else the one that it is in: an item of a list isn't one itself. */
    readonly property?: { name: string; values: string[]; valueAt: number };
    readonly isProperty: boolean;
}

/** The most that is read. More than a few pages are only there when a program notes each of its steps. */
const MOST = 8 << 20;

/** Who defined a property, and the name for that in this plugin. A file can choose its own: older ones have `xap`. */
const SPACES: Record<string, string> = {
    "adobe:ns:meta/": "x",
    "http://www.w3.org/1999/02/22-rdf-syntax-ns#": "rdf",
    "http://purl.org/dc/elements/1.1/": "dc",
    "http://ns.adobe.com/xap/1.0/": "xmp",
    "http://ns.adobe.com/xap/1.0/mm/": "xmpMM",
    "http://ns.adobe.com/xap/1.0/sType/ResourceEvent#": "stEvt",
    "http://ns.adobe.com/tiff/1.0/": "tiff",
    "http://ns.adobe.com/exif/1.0/": "exif",
    "http://ns.adobe.com/exif/1.0/aux/": "aux",
    "http://cipa.jp/exif/1.0/": "exifEX",
    "http://ns.adobe.com/photoshop/1.0/": "photoshop",
    "http://iptc.org/std/Iptc4xmpCore/1.0/xmlns/": "Iptc4xmpCore",
    "http://iptc.org/std/Iptc4xmpExt/2008-02-29/": "Iptc4xmpExt",
    "http://www.metadataworkinggroup.com/schemas/regions/": "mwg-rs",
    "http://ns.microsoft.com/photo/1.2/": "MP",
    "http://ns.microsoft.com/photo/1.2/t/RegionInfo#": "MPRI",
    "http://ns.microsoft.com/photo/1.2/t/Region#": "MPReg",
};

/** What is no property: the frame that all of them are in, and what says more about one. */
const FRAME = /^(?:rdf|x|xml|xmlns):|^xmlns$/;

/** What XML takes for a space, and what a name is made of. For `\s`, the last byte of an "à" would be a space, too. */
const SPACE = String.raw`[\0- ]`;
const NAME = String.raw`[^\0- "'/<=>!?]+`;

/** A comment or an instruction, the end of an element, its beginning with its attributes, and a text. */
const TOKENS = new RegExp(
    [
        String.raw`<!--[^]*?-->|<\?[^]*?\?>`,
        `</(${NAME})${SPACE}*>`,
        `<(${NAME})((?:${SPACE}+${NAME}${SPACE}*=${SPACE}*(?:"[^"]*"|'[^']*'))*)${SPACE}*(/?)>`,
        "[^<]+|<",
    ].join("|"),
    "g",
);

const ATTRIBUTES = new RegExp(`${SPACE}+(${NAME})${SPACE}*=${SPACE}*(?:"([^"]*)"|'([^']*)')`, "g");

/** The names that a file has for those who define properties. */
const PREFIXES = new RegExp(`${SPACE}xmlns:(${NAME})${SPACE}*=${SPACE}*["']([^"']*)`, "g");

export async function propertiesIn(source: Source): Promise<XmpProperty[]> {
    return propertiesOf(await source.read(0, MOST)).map((property) => ({
        ...property,
        name: textOf(toBytes(property.name)),
        at: source.start + property.at,
        valueAt: source.start + property.valueAt,
    }));
}

function propertiesOf(bytes: Bytes): XmpProperty[] {
    const text = latin(bytes);
    const nameOf = namesIn(text);
    const valueOf = (at: number, length: number) => plain(textOf(bytes.subarray(at, at + length)));
    const found: XmpProperty[] = [];
    const open: Open[] = [];

    function begin(tag: string, attributes: string, at: number) {
        const around = open.at(-1)?.property;
        const name = nameOf(tag);
        const isProperty = !FRAME.test(name);
        const before = around ? `${around.name}/` : "";
        const property = isProperty ? { name: before + name, values: [], valueAt: 0 } : around;
        const inside = property ? `${property.name}/` : "";
        for (const match of attributes.matchAll(ATTRIBUTES)) {
            const [whole, attribute, value, quoted = value] = match;
            const own = nameOf(attribute);
            if (FRAME.test(own)) continue;
            const { length } = quoted;
            const from = at + 1 + tag.length + match.index;
            const valueAt = from + whole.length - length - 1;
            const values = length ? [valueOf(valueAt, length)] : [];
            found.push({ name: inside + own, values, at: from, length: whole.length, valueAt });
        }
        open.push({ tag, at, property, isProperty });
    }

    function end(tag: string, at: number) {
        // In a broken file, an element can end that never began, or never end.
        if (!open.some((element) => element.tag === tag)) return;
        for (let last = open.pop(); last; last = last.tag === tag ? undefined : open.pop()) {
            if (last.isProperty && last.property) found.push({ ...last.property, at: last.at, length: at - last.at });
        }
    }

    for (const { index, 0: whole, 1: closed, 2: opened, 3: attributes, 4: isEmpty } of text.matchAll(TOKENS)) {
        if (opened) begin(opened, attributes, index);
        if (closed || isEmpty) end(closed ?? opened, index + whole.length);
        const property = open.at(-1)?.property;
        const textAt = whole.search(/[^\0- ]/);
        if (whole.startsWith("<") || textAt < 0 || !property) continue;
        property.valueAt ||= index + textAt;
        property.values.push(valueOf(index, whole.length));
    }
    return found;
}

/** Finds out what the names in a packet are called here. */
function namesIn(text: string): (name: string) => string {
    const nameFor = (prefix: string, uri: string) => (Object.hasOwn(SPACES, uri) ? SPACES[uri] : prefix);
    const known = new Map(
        Array.from(text.matchAll(PREFIXES), ([, prefix, uri]) => [prefix, nameFor(prefix, uri)] as const),
    );
    return (name) => name.replace(/^[^:]+(?=:)/, (prefix) => known.get(prefix) ?? prefix);
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

/** The text that a piece of XML stands for. */
const plain = (xml: string): string =>
    xml.replace(/&(?:#x([0-9A-Fa-f]{1,6})|#(\d{1,7})|(\w+));/g, (whole, hex, decimal, name) => {
        if (name) return Object.hasOwn(ENTITIES, name) ? ENTITIES[name] : whole;
        const code = hex ? parseInt(hex, 16) : Number(decimal);
        return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    });
