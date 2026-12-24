// Writes the HTML of a stranger anew, so that a page made of it can be opened without worry: only tags and attributes that
// say how a text looks, nothing that runs, and nothing that is fetched.

import { linkTo } from "../text/links.ts";
import { isUnseen } from "./seen.ts";
import type { Attributes } from "./tokens.ts";
import { EMPTY, type Element, type Node } from "./tree.ts";

/** Gives a picture of the message as an address that has all of it ("data:"), or nothing for one that isn't there. */
export type Embedded = (source: string) => string | undefined;

/** All others are left out, and what is in them stays. */
const TAGS = new Set(
    `a abbr address article aside b bdi bdo big blockquote br caption center cite code col colgroup dd del details dfn div
    dl dt em figcaption figure font footer h1 h2 h3 h4 h5 h6 header hr i img ins kbd li main mark nav ol p pre q s samp
    section small span strike strong sub summary sup table tbody td tfoot th thead tr tt u ul var wbr`.split(/\s+/),
);

const ATTRIBUTES = new Set(
    `align alt bgcolor border cellpadding cellspacing color colspan dir face height lang rowspan size start title type
    valign value width`.split(/\s+/),
);

export const cleaned = (nodes: readonly Node[], embedded: Embedded): string =>
    nodes.map((node) => (typeof node === "string" ? escaped(node) : elementOf(node, embedded))).join("");

/** A text as it can stand in HTML, between tags or in an attribute. */
export const escaped = (text: string): string =>
    text.replace(/[&<>"]/g, (sign) => `&#${sign.charCodeAt(0)};`).replaceAll("\0", "");

function elementOf(element: Element, embedded: Embedded): string {
    if (isUnseen(element)) return "";
    const inside = cleaned(element.children, embedded);
    // The page has a body of its own, and the colors of the stranger's one belong to the text in it.
    const name = element.name === "body" ? "div" : element.name;
    if (!TAGS.has(name)) return inside;
    const attributes = attributesOf(element, embedded).map(([key, value]) => ` ${key}="${escaped(value)}"`);
    return `<${name}${attributes.join("")}>${EMPTY.includes(name) ? "" : `${inside}</${name}>`}`;
}

function attributesOf({ name, attributes }: Element, embedded: Embedded): [string, string][] {
    const kept = Array.from(attributes).filter(([key]) => ATTRIBUTES.has(key));
    const link = name === "a" ? linkTo(attributes.get("href") ?? "") : undefined;
    const picture = name === "img" ? embedded(attributes.get("src") ?? "") : undefined;
    const style = styleOf(name, attributes);
    if (link) kept.push(["href", link]);
    if (picture) kept.push(["src", picture]);
    if (style) kept.push(["style", style]);
    return kept;
}

/** What fetches something, and signs by which that can be hidden. */
const FETCHES = /[\\@]|\/\*|url|src|image|expression|behaviou?r|binding/i;

function styleOf(name: string, attributes: Attributes): string {
    const styles = (attributes.get("style") ?? "").split(";");
    const [background, color] = name === "body" ? [attributes.get("bgcolor"), attributes.get("text")] : [];
    if (background) styles.unshift(`background:${background}`);
    if (color) styles.unshift(`color:${color}`);
    // Outlook says in a list of styles, which isn't kept, that its paragraphs have no room around them.
    if (/^Mso/.test(attributes.get("class") ?? "")) styles.unshift("margin:0");
    return styles.filter((style) => style.trim() && !FETCHES.test(style)).join(";");
}
