// WITH RECURSIVE: a query that reads its own answer, such as all folders below a folder.

import type { Memory } from "../data/memory.ts";
import { allOf, inPieces } from "../data/table.ts";
import { type Row, type Rows, weightOf } from "../data/values.ts";
import { say } from "../words.ts";
import { Mistake } from "./mistake.ts";
import { isSame } from "./names.ts";
import { ended, firstOnly, planLimits } from "./order.ts";
import type { Around, Plan } from "./plan.ts";
import { checkWidth, planQuery, renamed, withNames } from "./query.ts";
import { planSelect } from "./select.ts";
import type { From, Named, Query, Select } from "./syntax.ts";

/** Whether one of the query's SELECTs reads the table that is called so. */
export const refersTo = ({ first, more }: Query, name: string): boolean =>
    [first, ...more.map(({ select }) => select)].some(({ from }) => reads(from, name));

function reads(from: From | undefined, name: string): boolean {
    if (!from) return false;
    if (from.kind === "join") return reads(from.left, name) || reads(from.right, name);
    return from.kind === "table" && from.file === undefined && isSame(from.name, name);
}

/**
 * Understands such a query. It begins with the SELECTs that don't read its answer. Then the others get the rows that
 * came last, and give the next ones, until there are none.
 */
export function planRecursive(named: Named, outside: Around): Plan {
    const { question } = outside;
    const around = withNames(named.query, outside);
    const { begin, again, isOnce } = partsOf(named);
    const start = planQuery(begin, around);
    const columns = renamed(start.columns, named);
    const all = allOf(columns);

    // The rows that came last. All that is worked out of them is new with each step.
    let last: Row[] = [];
    let step = 0n;
    const ofStep = { value: () => step };
    const itself: Plan = {
        columns,
        borrowed: [ofStep],
        prepare: (needed) => () => inPieces(last.map((row) => needed.map((column) => row[column]))),
    };
    const inside = { ...around, named: new Map(around.named).set(named.name.toLowerCase(), itself) };
    const steps = again.map((select) => {
        const plan = planSelect(select, { order: [] }, inside);
        checkWidth(select, plan, columns.length);
        return plan;
    });

    async function* rows(): Rows {
        const [first, ...next] = [start, ...steps].map((plan) => plan.prepare(all));
        const [ofLast, ofAll] = [question.memory(), question.memory()];
        const isNew = isOnce ? firstOnly(columns, ofAll) : () => true;
        try {
            for (let answers = [first]; ; answers = next) {
                ofLast.clear();
                const found = await newRowsOf(answers, isNew, ofLast);
                if (found.length === 0) return;
                yield* inPieces(found);
                await question.pause();
                last = found;
                step += 1n;
            }
        } finally {
            ofLast.clear();
            ofAll.clear();
        }
    }
    const limits = planLimits(named.query, around);
    const borrowed = [start, ...steps, limits].flatMap((part) => part.borrowed);
    return {
        columns,
        borrowed: borrowed.filter((one) => one !== ofStep),
        prepare: (needed) => () => ended(rows(), undefined, limits, needed, question),
    };
}

async function newRowsOf(
    answers: readonly (() => Rows)[],
    isNew: (row: Row) => boolean,
    memory: Memory,
): Promise<Row[]> {
    const found: Row[] = [];
    for (const answer of answers) {
        for await (const piece of answer()) {
            for (const row of piece.filter(isNew)) {
                memory.grow(weightOf(row));
                found.push(row);
            }
        }
    }
    return found;
}

/**
 * The SELECTs that a query begins with, those that read its own answer, and whether it leaves out what it had before.
 */
function partsOf({ at, name, query }: Named): { begin: Query; again: Select[]; isOnce: boolean } {
    const { first, more, order } = query;
    const start = more.findIndex(({ select }) => reads(select.from, name));
    const again = more.slice(start);
    const goesOn = again.every(({ how, select }) => how.startsWith("UNION") && reads(select.from, name));
    if (reads(first.from, name) || !goesOn) {
        const sentence = "“{name}” reads itself. It has to be a SELECT that begins, UNION ALL, and one that goes on";
        throw new Mistake(at, say(sentence, { name }));
    }
    if (order.length) {
        const [{ value }] = order;
        throw new Mistake(
            value.at,
            say("A query that reads itself has no ORDER BY. Put it at the end of the question"),
        );
    }
    const begin = { at, with: [], first, more: more.slice(0, start), order: [] };
    return { begin, again: again.map(({ select }) => select), isOnce: again.some(({ how }) => how === "UNION") };
}
