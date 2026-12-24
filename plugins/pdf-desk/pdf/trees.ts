// Trees of names and of numbers: long lists of keys with their values, cut up so that a reader needs only a part of them.

import { dictOf, isRef, listIn, RefMap, resolved, type Value } from "./values.ts";

/** The keys and values of a tree, in the order in which they stand there. `leaves` is what its lists are called. */
export async function* entriesOf(
    tree: Value | undefined,
    leaves: "Names" | "Nums",
): AsyncGenerator<[key: Value, value: Value]> {
    const seen = new RefMap<true>();
    async function* visit(node: Value | undefined): AsyncGenerator<[key: Value, value: Value]> {
        if (node && isRef(node)) {
            if (seen.get(node)) return;
            seen.set(node, true);
        }
        const dict = await dictOf(node);
        const pairs = await listIn(dict, leaves);
        for (let at = 0; at + 1 < pairs.length; at += 2) yield [await resolved(pairs[at]), pairs[at + 1]];
        for (const kid of await listIn(dict, "Kids")) yield* visit(kid);
    }
    yield* visit(tree);
}
