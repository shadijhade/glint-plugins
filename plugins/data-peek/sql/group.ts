// GROUP BY: makes one row of all rows that have the same values, with what the aggregate functions say of them.

import type { Memory } from "../data/memory.ts";
import { inPieces } from "../data/table.ts";
import { ENTRY, type Key, type Row, type Rows, weightOf, weightOfCell } from "../data/values.ts";
import type { Gatherer } from "./aggregates.ts";
import { ready } from "./conditions.ts";
import { isTrue } from "./numbers.ts";
import { keyer, orderBy, sort } from "./order.ts";
import type { Compiled, Gathers, Question } from "./plan.ts";

/** About how many bytes a function takes for each group: a sum, what it has lost, and how many numbers there were. */
const SUMMED = 64;

/**
 * The rows of the groups, in the order of the values that they have in common. Each is a row of its group, and behind
 * it stands what the aggregate functions give. Without `keys`, all rows are one group, even if there are none.
 */
export async function* grouped(rows: Rows, keys: readonly Compiled[], gathers: Gathers, question: Question): Rows {
    const memory = question.memory();
    try {
        await ready([gathers.context]);
        const gatherers = gathers.calls.map((call) => call.gather(memory));
        const { heads, commons } = await gather(rows, keys, gathers, gatherers, memory);
        if (keys.length === 0) {
            const head = heads[0] ?? Array(gathers.context.scope.width).fill(null);
            yield [[...head, ...gatherers.map((gatherer) => gatherer.result(0))]];
            return;
        }
        const rising = keys.map(() => ({ isDescending: false }));
        const order = orderBy(rising, keys, [...keys.keys()]);
        for await (const piece of inPieces(await sort(commons, order, question, memory))) {
            yield piece.map((row) => {
                const group = Number(row[keys.length]);
                return [...heads[group], ...gatherers.map((gatherer) => gatherer.result(group))];
            });
        }
    } finally {
        memory.clear();
    }
}

/**
 * For each group a row that stands for it, and the values that its rows have in common, with its number behind them.
 */
type Groups = { readonly heads: Row[]; readonly commons: Row[] };

async function gather(
    rows: Rows,
    keys: readonly Compiled[],
    { context, calls }: Gathers,
    gatherers: readonly Gatherer[],
    memory: Memory,
): Promise<Groups> {
    const heads: Row[] = [];
    const commons: Row[] = [];
    const groups = new Map<Key, number>();
    const keyFor = keyer(keys);
    // Beside min() or max(), the other values are those of the row that it was found in. The last of several decides.
    const leader = calls.findLastIndex(({ isLeading }) => isLeading);
    for await (const piece of rows) {
        for (const row of piece) {
            for (const answer of context.before) await answer(row);
            const common = keys.map((key) => key.run(row));
            const key = keyFor(common);
            let group = groups.get(key);
            if (group === undefined) {
                group = heads.push(row) - 1;
                groups.set(key, group);
                // In a list that is made with "..." there would be room for many more values.
                commons.push(common.concat(group));
                memory.grow(weightOf(row) + weightOf(common) + ENTRY + weightOfCell(key) + SUMMED * calls.length);
            }
            for (const [index, { where, values }] of calls.entries()) {
                if (where && !isTrue(where.run(row))) continue;
                if (gatherers[index].add(group, values(row)) && index === leader) heads[group] = row;
            }
        }
    }
    return { heads, commons };
}
