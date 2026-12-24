// What of HTML a person sees, by the names of its tags and by the styles in them.

import type { Attributes } from "./tokens.ts";
import type { Element, Node } from "./tree.ts";

/** The styles of a tag in small letters and without spaces, each between two semicolons: ";display:none;". */
export const styleOf = (attributes: Attributes): string =>
    `;${(attributes.get("style") ?? "").toLowerCase().replace(/\s+/g, "")};`;

/** They aren't for a person, or need a program to be seen. */
const UNSEEN = new Set(
    `applet audio canvas datalist embed head iframe link map math meta object script select style svg template textarea
    title video xml`.split(/\s+/),
);

const HIDDEN = /;(display:none|visibility:hidden|(max-height|opacity):0(px)?;)/;

/** Many mails hide a text in them that is only for the list of messages, or have one more for small screens. */
export const isUnseen = ({ name, attributes }: Element): boolean =>
    UNSEEN.has(name) || attributes.has("hidden") || HIDDEN.test(styleOf(attributes));

/**
 * The parts that a list or a table is made of, by their names. What else stands there becomes one with the first of the
 * names, so that nothing is lost.
 */
export const partsOf = (children: readonly Node[], ...names: readonly string[]): Element[] =>
    children.flatMap((child) => {
        if (typeof child === "string" ? !child.trim() : isUnseen(child)) return [];
        if (typeof child !== "string" && names.includes(child.name)) return [child];
        return [{ name: names[0], attributes: new Map(), children: [child] }];
    });
