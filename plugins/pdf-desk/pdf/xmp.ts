// XMP: what a file says of itself, as XML. Only what is asked for is changed in it, and all else stays as it was.

import type { Bytes } from "./bytes.ts";

/** The names that XMP has for whose words it speaks. */
export const DUBLIN_CORE = "http://purl.org/dc/elements/1.1/";
export const PDF = "http://ns.adobe.com/pdf/1.3/";
export const XMP = "http://ns.adobe.com/xap/1.0/";
const PDF_A = "http://www.aiim.org/pdfa/ns/id/";
const PDF_UA = "http://www.aiim.org/pdfua/ns/id/";
const RDF = "http://www.w3.org/1999/02/22-rdf-syntax-ns#";

/** A property: whose word it is, and the word. */
export interface Property {
    readonly space: string;
    readonly name: string;
}

export function xmlOf(bytes: Bytes): string {
    const [first, second] = bytes;
    const encoding =
        first === 0xfe && second === 0xff ? "utf-16be" : first === 0xff && second === 0xfe ? "utf-16le" : "utf-8";
    return new TextDecoder(encoding).decode(bytes);
}

/** `xml` without the claim to follow a standard, which the file does no longer when it is written anew. */
export function withoutClaims(xml: string): string {
    return [PDF_A, PDF_UA].reduce((left, space) => without(left, { space, name: "[\\w.-]+" }), xml);
}

/** The texts of a property: one, or those of a list. There are none when `xml` doesn't have it. */
export function textsIn(xml: string, property: Property): string[] {
    for (const prefix of prefixesOf(xml, property.space)) {
        const [, , attribute] = attributeOf(prefix, property.name).exec(xml) ?? [];
        if (attribute !== undefined) return [plain(attribute)];
        const [, element] = elementOf(prefix, property.name).exec(xml) ?? [];
        if (element === undefined) continue;
        const items = [...element.matchAll(/<[\w.-]+:li\b[^>]*?(?:\/>|>([^]*?)<\/[\w.-]+:li\s*>)/g)];
        return (items.length ? items.map(([, item = ""]) => item) : [element]).map(plain);
    }
    return [];
}

/** `xml` with `element` as what it says of `property`, or without the property when there is none. */
export function withProperty(xml: string, property: Property, element?: (prefix: string) => string): string {
    const left = without(xml, property);
    const [rdf] = prefixesOf(left, RDF);
    if (!element || !rdf) return left;
    // All that is said here is of the same thing, and in most files that has an empty name.
    const [, about = ""] = new RegExp(`\\s${rdf}:about\\s*=\\s*["']([^"']*)`).exec(left) ?? [];
    const description =
        `<${rdf}:Description ${rdf}:about="${about}" xmlns:own="${property.space}">` +
        `${element(rdf)}</${rdf}:Description>\n`;
    return left.replace(new RegExp(`</${rdf}:RDF\\s*>`), (end) => description + end);
}

/** `text` as it stands in XML. */
export const escaped = (text: string): string =>
    text
        .replace(/[&<>"]/g, (sign) => `&#${sign.charCodeAt(0)};`)
        .replace(/[^\t\n\r -\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, "");

function without(xml: string, { space, name }: Property): string {
    return prefixesOf(xml, space).reduce((left, prefix) => {
        const ofPrefix = [attributeOf(prefix, name), elementOf(prefix, name)];
        return ofPrefix.reduce((text, pattern) => text.replace(new RegExp(pattern, "g"), ""), left);
    }, xml);
}

/** What the words of `space` begin with in `xml`. Each file can choose that itself, and more than once. */
function prefixesOf(xml: string, space: string): string[] {
    const found = xml.matchAll(/\sxmlns:([\w.-]+)\s*=\s*["']([^"']*)["']/g);
    return [...new Set(Array.from(found).flatMap(([, prefix, uri]) => (uri === space ? [prefix] : [])))];
}

const attributeOf = (prefix: string, name: string): RegExp =>
    new RegExp(`\\s${prefix}:${name}\\s*=\\s*(["'])([^]*?)\\1`);

const elementOf = (prefix: string, name: string): RegExp =>
    new RegExp(`<${prefix}:(?:${name})(?:\\s[^>]*?)?(?:/>|(?<!/)>([^]*?)</${prefix}:(?:${name})\\s*>)`);

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

/** The text in a piece of XML. */
function plain(xml: string): string {
    return xml
        .replace(/<[^>]*>/g, "")
        .replace(/&(?:#x([0-9A-Fa-f]{1,6})|#(\d{1,7})|(\w+));/g, (whole, hex, decimal, name) => {
            if (name) return ENTITIES[name] ?? whole;
            const code = hex ? parseInt(hex, 16) : Number(decimal);
            return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
        })
        .trim();
}
