// Answers questions about the tables of files. This is the way into the engine.

import { counting, shortage } from "../data/memory.ts";
import { allOf, type Column, type Formulated, type Source, type Table, type View } from "../data/table.ts";
import type { Rows } from "../data/values.ts";
import { say } from "../words.ts";
import { planFormulas } from "./formulas.ts";
import { Mistake } from "./mistake.ts";
import { isSame, namesLike } from "./names.ts";
import type { Plan, Question } from "./plan.ts";
import { readQuestion } from "./queries.ts";
import { planQuery, renamed } from "./query.ts";

/**
 * A file with a name for questions, as in `shop.orders`. It is needed where two files have a table of the same name.
 */
export type Asked = Pick<Source, "tables" | "views"> & { readonly name: string };

export type Answer = { readonly columns: readonly Column[]; readonly rows: () => Rows };

/** Hears that so many more rows were read, or of a pause without any. It throws an error to stop the question. */
export type Watch = (rows: number) => Promise<void>;

/** Understands a question, or throws a `Mistake`. The files are read when the rows of the answer are. */
export function answerTo(question: string, files: readonly Asked[], watch: Watch): Answer {
    const running = runningWith(watch);
    const { columns, prepare } = planText(question, files, running);
    const rows = prepare(allOf(columns));
    return { columns, rows: () => ending(rows(), running) };
}

/** A view of a file as if it were a table. Its question is answered whenever its rows are read. */
export function tableFrom(view: View | Formulated, file: Asked, watch: Watch): Table {
    const running = runningWith(watch);
    const { columns, prepare } = planView(view, file, running);
    return { name: view.name, columns, rows: (wanted) => ending(prepare(wanted)(), running) };
}

/** What is the same for a question and for the views that it uses. */
type Running = Omit<Question, "planOf" | "hasLongNumbers"> & { readonly read: Watch; readonly end: () => void };

function runningWith(watch: Watch): Running {
    const { part, clear } = counting();
    return { memory: part, pause: () => watch(0), read: watch, end: clear };
}

/** The rows of an answer. Behind the last one, or when nobody wants more of them, nothing is kept any more. */
async function* ending(rows: Rows, { end }: Running): Rows {
    try {
        yield* rows;
    } catch (error) {
        // It is about a text of more than 500 million letters.
        throw error instanceof RangeError && /string length/.test(error.message) ? shortage() : error;
    } finally {
        end();
    }
}

const planText = (text: string, files: readonly Asked[], running: Running): Plan =>
    planQuery(readQuestion(text), { question: questionOf(files, running), named: new Map() });

function questionOf(files: readonly Asked[], running: Running): Question {
    const planOf = (at: number, name: string, file?: string): Plan => {
        const { table, from } = find(at, name, file, files);
        return "rows" in table ? planTable(table, running) : planView(table, from, running);
    };
    const hasLongNumbers = files.some(({ tables }) => tables.some(({ hasSqlNumbers }) => !hasSqlNumbers));
    return { ...running, planOf, hasLongNumbers };
}

function find(at: number, name: string, file: string | undefined, files: readonly Asked[]) {
    const all = files
        .filter((from) => file === undefined || isSame(from.name, file) || (files.length === 1 && isSame(file, "main")))
        .flatMap((from) => [...from.tables, ...from.views].map((table) => ({ table, from })));
    const exact = all.filter(({ table }) => table.name === name);
    const found = exact.length ? exact : all.filter(({ table }) => isSame(table.name, name));
    if (found.length === 1) return found[0];
    if (found.length > 1) {
        const example = `${found[0].from.name}.${name}`;
        throw new Mistake(
            at,
            say("More than one file has “{name}”. Say which one is meant, as in {example}", { name, example }),
        );
    }
    if (all.length > 0) {
        const names = namesLike(
            name,
            all.map(({ table }) => table.name),
        );
        throw new Mistake(at, say("There is no table “{name}”. There are {names}", { name, names, n: all.length }));
    }
    if (file === undefined) throw new Mistake(at, say("There is no table “{name}”, as the file has none", { name }));
    const names = files.map((from) => from.name).join(", ");
    throw new Mistake(at, say("There is no file “{file}” here. There are {names}", { file, names, n: files.length }));
}

const planTable = ({ columns, hasRowid, rows }: Table, { read }: Running): Plan => ({
    columns,
    hasRowid,
    borrowed: [],
    prepare: (needed) =>
        async function* () {
            for await (const piece of rows(needed)) {
                await read(piece.length);
                yield piece;
            }
        },
});

/** Has a view answered by the question that the file has for it, and a table by its formulas. */
function planView(view: View | Formulated, { name, tables, views }: Asked, running: Running): Plan {
    try {
        if ("held" in view) return planFormulas(view, planTable(view.held, running), questionOf([], running));
        // It can't ask itself.
        const others = views.filter((other) => other !== view);
        const plan = planText(view.question, [{ name, tables, views: others }], running);
        return { ...plan, columns: renamed(plan.columns, { ...view, at: 0 }) };
    } catch (error) {
        if (!(error instanceof Mistake)) throw error;
        throw new Error(say("The view “{name}” can't be read. {reason}", { name: view.name, reason: error.message }));
    }
}
