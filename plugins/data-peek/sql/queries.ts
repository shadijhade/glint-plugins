// Reads the queries of a question: SELECT with all its parts, WITH, and what UNION and the like put together.

import { say } from "../words.ts";
import { checkLength, type Cursor, cursorOver, MOST_QUERIES } from "./cursor.ts";
import { beginsQuery, readExpression } from "./expressions.ts";
import { Mistake } from "./mistake.ts";
import type { Expression, From, JoinKind, Named, Order, Query, Result, Select, Union } from "./syntax.ts";

/** What would change a file. */
const CHANGES = ["INSERT", "UPDATE", "DELETE", "REPLACE", "CREATE", "DROP", "ALTER", "TRUNCATE", "MERGE"];

/** The parts of a SELECT, in the order that SQL wants. */
const PARTS = ["FROM", "WHERE", "GROUP", "HAVING", "ORDER", "LIMIT"];

/** Words behind the name of a table that begin a join, and are no other name for it. */
const JOINS = ["NATURAL", "LEFT", "RIGHT", "FULL", "INNER", "CROSS", "OUTER"];

/** Reads a whole question. */
export function readQuestion(question: string): Query {
    const cursor = cursorOver(question);
    const { at, key } = cursor.peek();
    if (CHANGES.includes(key)) {
        throw new Mistake(at, say("{word} would change the file, and files are only read here", { word: key }));
    }
    if (!beginsQuery(cursor)) throw new Mistake(at, say("A question begins with SELECT, as in SELECT * FROM orders"));
    const query = readQuery(cursor);
    if (cursor.takes(";") && cursor.peek().kind !== "end") {
        throw new Mistake(cursor.peek().at, say("One question at a time: another one begins here"));
    }
    const rest = cursor.peek();
    if (rest.kind === "end") return query;
    if (PARTS.includes(rest.key)) {
        throw new Mistake(rest.at, say("The order is SELECT, FROM, WHERE, GROUP BY, HAVING, ORDER BY, LIMIT"));
    }
    throw new Mistake(rest.at, say("“{found}” can't stand here", { found: question.slice(rest.at, rest.end) }));
}

export function readQuery(cursor: Cursor): Query {
    const { at } = cursor.peek();
    const named = cursor.takes("WITH") ? readWith(cursor) : [];
    checkLength(named.length, at, MOST_QUERIES);
    const first = readSelect(cursor);
    const more: { how: Union; select: Select }[] = [];
    for (let how = readUnion(cursor); how; how = readUnion(cursor)) {
        checkLength(more.length + 1, cursor.peek().at, MOST_QUERIES);
        more.push({ how, select: readSelect(cursor) });
    }
    const order = takesWithBy(cursor, "ORDER") ? readOrders(cursor) : [];
    return { at, with: named, first, more, order, ...readLimit(cursor) };
}

function readWith(cursor: Cursor): Named[] {
    // SQLite wants the word only out of courtesy to other databases.
    cursor.takes("RECURSIVE");
    return cursor.list(() => {
        const { at } = cursor.peek();
        const name = cursor.name();
        const columns = cursor.peek().key === "(" ? cursor.inside(() => cursor.list(cursor.name)) : undefined;
        cursor.expects("AS");
        // How it is worked out makes no difference to the answer.
        if (!cursor.takes("NOT", "MATERIALIZED")) cursor.takes("MATERIALIZED");
        return { at, name, columns, query: cursor.inside(() => readQuery(cursor)) };
    });
}

function readUnion(cursor: Cursor): Union | undefined {
    if (cursor.takes("UNION", "ALL")) return "UNION ALL";
    if (cursor.takes("UNION")) return "UNION";
    if (cursor.takes("INTERSECT")) return "INTERSECT";
    return cursor.takes("EXCEPT") ? "EXCEPT" : undefined;
}

/** The rows of VALUES, as `SELECT * FROM` them. */
function readValues(cursor: Cursor): Select {
    const { at } = cursor.next();
    const rows = cursor.list(() => {
        const { at } = cursor.peek();
        return { at, values: cursor.inside(() => cursor.list(() => readExpression(cursor))) };
    });
    return { at, isDistinct: false, results: [{ kind: "all", at }], from: { at, kind: "values", rows }, group: [] };
}

function readSelect(cursor: Cursor): Select {
    const { at, key } = cursor.peek();
    if (key === "VALUES") return readValues(cursor);
    cursor.expects("SELECT");
    const isDistinct = cursor.takes("DISTINCT");
    if (!isDistinct) cursor.takes("ALL");
    const results = cursor.list(() => readResult(cursor));
    const behind = cursor.peek();
    if (cursor.isName() || behind.kind === "text") {
        throw new Mistake(behind.at, say("A comma or FROM is missing before “{found}”", { found: behind.text }));
    }
    const from = cursor.takes("FROM") ? readFrom(cursor) : undefined;
    const where = cursor.takes("WHERE") ? readExpression(cursor) : undefined;
    const group = takesWithBy(cursor, "GROUP") ? cursor.list(() => readExpression(cursor)) : [];
    const having = cursor.takes("HAVING") ? readExpression(cursor) : undefined;
    return { at, isDistinct, results, from, where, group, having };
}

/** Goes on if GROUP BY or ORDER BY stands here. The second word is easily forgotten. */
function takesWithBy(cursor: Cursor, word: "GROUP" | "ORDER"): boolean {
    const isThere = cursor.takes(word);
    if (isThere) cursor.expects("BY");
    return isThere;
}

function readResult(cursor: Cursor): Result {
    const { at } = cursor.peek();
    if (cursor.takes("*")) return { kind: "all", at };
    if (cursor.isName() && cursor.peek(1).key === "." && cursor.peek(2).key === "*") {
        const table = cursor.name();
        cursor.takes(".", "*");
        return { kind: "all", at, table };
    }
    const value = readExpression(cursor);
    const written = cursor.textFrom(at);
    const alias = readAlias(cursor);
    return { kind: "one", value, name: alias ?? written, isNamed: alias !== undefined };
}

/** Another name for a column or a table: with AS, or only behind it. */
function readAlias(cursor: Cursor): string | undefined {
    if (cursor.takes("AS")) return cursor.peek().kind === "text" ? cursor.next().text : cursor.name();
    return cursor.isName() && !JOINS.includes(cursor.peek().key) ? cursor.name() : undefined;
}

function readFrom(cursor: Cursor): From {
    let left = readTable(cursor);
    for (let length = 1; ; length += 1) {
        const { at } = cursor.peek();
        const join = readJoin(cursor);
        if (!join) return left;
        checkLength(length, at);
        const right = readTable(cursor);
        const on = cursor.takes("ON") ? readExpression(cursor) : undefined;
        const using = !on && cursor.takes("USING") ? cursor.inside(() => cursor.list(cursor.name)) : undefined;
        left = { at, kind: "join", ...join, left, right, on, using };
    }
}

function readJoin(cursor: Cursor): { how: JoinKind; isNatural: boolean } | undefined {
    if (cursor.takes(",") || cursor.takes("JOIN")) return { how: "inner", isNatural: false };
    if (!JOINS.includes(cursor.peek().key)) return undefined;
    const isNatural = cursor.takes("NATURAL");
    let how: JoinKind = "inner";
    if (cursor.takes("LEFT")) how = "left";
    else if (cursor.takes("RIGHT")) how = "right";
    else if (cursor.takes("FULL")) how = "full";
    if (how !== "inner") cursor.takes("OUTER");
    else if (!cursor.takes("INNER")) cursor.takes("CROSS");
    cursor.expects("JOIN");
    return { how, isNatural };
}

function readTable(cursor: Cursor): From {
    const { at } = cursor.peek();
    if (cursor.peek().key === "(") {
        const inner = cursor.inside((): From => {
            return beginsQuery(cursor) ? { at, kind: "query", query: readQuery(cursor) } : readFrom(cursor);
        });
        return inner.kind === "query" ? { ...inner, alias: readAlias(cursor) ?? inner.alias } : inner;
    }
    if (!cursor.isName()) {
        throw cursor.missing(say("The name of a table is missing at the end"), (found) =>
            say("The name of a table is missing before “{found}”", { found }),
        );
    }
    const name = cursor.name();
    if (cursor.takes(".")) return { at, kind: "table", file: name, name: cursor.name(), alias: readAlias(cursor) };
    return { at, kind: "table", name, alias: readAlias(cursor) };
}

export function readOrders(cursor: Cursor): Order[] {
    return cursor.list(() => {
        const value = readExpression(cursor);
        const isDescending = cursor.takes("DESC");
        if (!isDescending) cursor.takes("ASC");
        if (!cursor.takes("NULLS")) return { value, isDescending };
        if (cursor.takes("FIRST")) return { value, isDescending, nulls: "first" };
        cursor.expects("LAST");
        return { value, isDescending, nulls: "last" };
    });
}

function readLimit(cursor: Cursor): { limit?: Expression; offset?: Expression } {
    if (!cursor.takes("LIMIT")) return {};
    const limit = readExpression(cursor);
    if (cursor.takes("OFFSET")) return { limit, offset: readExpression(cursor) };
    // The other way round: LIMIT 20, 10 leaves out 20 rows and gives 10.
    return cursor.takes(",") ? { limit: readExpression(cursor), offset: limit } : { limit };
}
