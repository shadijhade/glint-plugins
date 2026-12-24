// The columns of a Parquet file. They can be nested, and then only the innermost ones have values in the file.

import { broken } from "../../data/broken.ts";
import { numberIn, type Struct, structIn, textIn } from "./thrift.ts";
import { type Kind, kindOf } from "./types.ts";

/**
 * Each value comes with two levels. Its definition says how much of what is around it is there, and its repetition
 * which of the lists around it goes on with it. Both count from the outside to the inside.
 */
type Levels = { readonly definition: number; readonly repetition: number };

/** An innermost column. Its levels are those of a value that is there. */
export type Leaf = Levels & {
    /** Its place among all of the file. */
    readonly number: number;
    readonly physical: number;
    /** How many bytes each value has, where that is always the same. */
    readonly length: number;
    readonly kind: Kind;
};

/** A column, or a part of one. */
export type Shape = {
    readonly name: string;
    readonly type: string;
    /** The definition from which on it is there. Below it, it is null. */
    readonly definition: number;
    /** The innermost columns that it consists of. */
    readonly leaves: readonly Leaf[];
    /** What is in it, if it is nested. */
    readonly parts?: readonly Shape[];
    readonly list?: List;
};

type List = {
    /** One of its items. That of a map has two parts, the key and the value. */
    readonly item: Shape;
    readonly isMap: boolean;
    /** The definition from which on it has an item, and the repetition that says that this is one more of them. */
    readonly filled: number;
    readonly repetition: number;
};

/** An element of the schema with those that are in it. */
type Element = { readonly struct: Struct; readonly name: string; readonly children: readonly Element[] };

/** How often an element stands in the one around it. The third way is exactly once. */
const isOptional = ({ struct }: Element): boolean => numberIn(struct, 3) === 1;
const isRepeated = ({ struct }: Element): boolean => numberIn(struct, 3) === 2;

/** The columns, from a list in which each element is followed by those that are in it. The first one has them all. */
export function readShapes(structs: readonly Struct[]): Shape[] {
    let next = 0;
    let leaves = 0;

    function read(depth: number): Element {
        const struct = structs[next];
        if (!struct || depth > 100) throw broken();
        next += 1;
        const children: Element[] = [];
        while (children.length < (numberIn(struct, 5) ?? 0)) children.push(read(depth + 1));
        return { struct, name: textIn(struct, 4), children };
    }

    function shapeOf(element: Element, around: Levels): Shape {
        if (!isRepeated(element)) {
            return contentOf(element, { ...around, definition: around.definition + (isOptional(element) ? 1 : 0) });
        }
        // Something repeated without a list around it is one itself, which is never null.
        return listOf(element.name, around, false, (inside) => contentOf(element, inside));
    }

    /** What an element is, at the levels at which it is there. */
    function contentOf({ struct, name, children }: Element, levels: Levels): Shape {
        const { definition } = levels;
        if (children.length === 0) {
            const kind = kindOf(struct);
            const leaf = {
                ...levels,
                number: leaves,
                physical: numberIn(struct, 1) ?? -1,
                length: numberIn(struct, 2) ?? 0,
                kind,
            };
            leaves += 1;
            return { name, type: kind.type, definition, leaves: [leaf] };
        }
        const [only] = children;
        if (children.length === 1 && isRepeated(only)) {
            if (isMap(struct) && only.children.length === 2) {
                return listOf(name, levels, true, (inside) => contentOf(only, inside));
            }
            if (isList(struct)) {
                const isAround = isOnlyAround(only, name);
                return listOf(name, levels, false, (inside) =>
                    isAround ? shapeOf(only.children[0], inside) : contentOf(only, inside),
                );
            }
        }
        const parts = children.map((child) => shapeOf(child, levels));
        const type = `struct<${parts.map((part) => `${part.name}: ${part.type}`).join(", ")}>`;
        return { name, type, definition, leaves: parts.flatMap((part) => part.leaves), parts };
    }
    return read(0).children.map((element) => shapeOf(element, { definition: 0, repetition: 0 }));
}

function listOf(name: string, around: Levels, isMap: boolean, readItem: (inside: Levels) => Shape): Shape {
    const inside = { definition: around.definition + 1, repetition: around.repetition + 1 };
    const item = readItem(inside);
    const type = isMap ? `map<${item.parts?.map((part) => part.type).join(", ")}>` : `list<${item.type}>`;
    const list = { item, isMap, filled: inside.definition, repetition: inside.repetition };
    return { name, type, definition: around.definition, leaves: item.leaves, list };
}

/**
 * Whether the repeated element of a list has the items in it, and isn't one itself. Files of the first years left that
 * open, and the format says how to tell it by the names.
 */
function isOnlyAround({ name, children }: Element, list: string): boolean {
    return children.length === 1 && !isRepeated(children[0]) && name !== "array" && name !== `${list}_tuple`;
}

/** Newer files say it in a struct with a number for each type, and older ones by other numbers. */
const isList = (struct: Struct): boolean => structIn(struct, 10)?.has(3) || numberIn(struct, 6) === 3;
const isMap = (struct: Struct): boolean => structIn(struct, 10)?.has(2) || [1, 2].includes(numberIn(struct, 6) ?? 0);
