// Works out the columns of a table that the file has only formulas for, as SQLite does it whenever they are read.

import { allOf, type Column, type Formulated } from "../data/table.ts";
import type { Cell, Row, Rows } from "../data/values.ts";
import { compile } from "./compile.ts";
import { cursorOver } from "./cursor.ts";
import { readExpression } from "./expressions.ts";
import { columnAt } from "./names.ts";
import { kept } from "./numbers.ts";
import { type Compiled, type Context, newContext, newScope, type Place, type Plan, type Question } from "./plan.ts";
import { worked } from "./select.ts";

/** Makes all columns of a table from the `plan` of those that the file holds. */
export function planFormulas({ name, columns }: Formulated, plan: Plan, question: Question): Plan {
    function prepare(needed: readonly number[]): () => Rows {
        const place: Place = { name, plan, needed: [], slots: [], doubles: new Set() };
        const context = newContext({ question, named: new Map() }, { ...newScope(), places: [place] });
        for (const { formula, ...column } of columns) if (formula) addFormula(column, formula, context);
        const values = needed.map((index) =>
            index < columns.length
                ? compile({ at: 0, kind: "column", name: columns[index].name, isQuoted: true }, context)
                : columnAt(place, plan.columns.length, context),
        );
        const rows = plan.prepare(place.needed);
        return () => worked(rows(), { after: context, values });
    }
    // A formula that makes no sense is found now, and not only once somebody reads the rows.
    prepare(allOf(columns));
    return { columns, hasRowid: plan.hasRowid, borrowed: [], prepare };
}

/** Lets expressions find a column by its formula. It can use other columns with formulas, before it and behind it. */
function addFormula(column: Column, formula: string, context: Context): void {
    const { merged } = context.scope;
    const key = column.name.toLowerCase();
    merged.set(key, () => {
        // In the meantime there is no such column, so that a formula can't lead back to itself.
        merged.delete(key);
        const { run } = compile(readExpression(cursorOver(formula)), context);
        const found: Compiled = {
            ...column,
            collation: column.collation ?? "BINARY",
            run: onceForEach((row) => kept(run(row), column.affinity)),
        };
        merged.set(key, () => found);
        return found;
    });
}

/** Works something out only once for a row, however many formulas use it. */
function onceForEach(work: (row: Row) => Cell): (row: Row) => Cell {
    let last: Row | undefined;
    let found: Cell = null;
    return (row) => {
        if (row !== last) [last, found] = [row, work(row)];
        return found;
    };
}
