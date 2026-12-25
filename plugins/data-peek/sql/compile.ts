// Makes functions of a question's expressions. Each gives the value of its expression for a row.

import { type Cell, compare, inSql, keyOf, type Plain, type Row } from "../data/values.ts";
import { compileCall } from "./calls.ts";
import { columnNamed } from "./names.ts";
import {
    affinityOf,
    cast,
    comparer,
    type Comparing,
    converter,
    fitsInteger,
    integerOf,
    isTrue,
    numberOf,
    sharedAffinity,
    textOf,
} from "./numbers.ts";
import { OPERATORS } from "./operators.ts";
import { globbing, likeness } from "./patterns.ts";
import { type Compiled, type Context, working } from "./plan.ts";
import { type Among, amongOf, answerTo, planInside } from "./subqueries.ts";
import type { Expression } from "./syntax.ts";

/** The kind of expression that is called so. */
type Of<Kind extends Expression["kind"]> = Extract<Expression, { kind: Kind }>;

export function compile(expression: Expression, context: Context): Compiled {
    switch (expression.kind) {
        case "value": {
            const { value, long = value } = expression;
            return working(context.question.hasLongNumbers ? () => long : () => value);
        }
        case "column":
            return columnNamed(expression, context);
        case "unary":
            return compileUnary(expression, context);
        case "binary":
            return compileBinary(expression, context);
        case "truth": {
            const of = compile(expression.of, context);
            return working((row) => (isTrue(of.run(row)) === expression.is ? 1n : 0n), [of]);
        }
        case "between":
            return compileBetween(expression, context);
        case "like":
            return compileLike(expression, context);
        case "in":
            return compileIn(expression, context);
        case "inQuery":
            return compileInQuery(expression, context);
        case "exists":
            return compileExists(expression, context);
        case "query":
            return compileQuery(expression, context);
        case "case":
            return compileCase(expression, context);
        case "cast": {
            const affinity = affinityOf(expression.to);
            const { run, collation, isCollated } = compile(expression.of, context);
            return { run: (row) => cast(run(row), affinity), affinity, collation, isCollated, type: "" };
        }
        case "collate":
            return { ...compile(expression.of, context), collation: expression.collation, isCollated: true };
        case "call":
            return compileCall(expression, context);
    }
}

/** What SQL says of something that holds, that doesn't, or that nobody knows. */
const truth = (value: boolean | null): Cell => (value === null ? null : value ? 1n : 0n);

function compileUnary({ operator, of }: Of<"unary">, context: Context): Compiled {
    const compiled = compile(of, context);
    const { run } = compiled;
    const known = (calculate: (value: Cell) => Cell) =>
        working(
            (row) => {
                const value = run(row);
                return value === null ? null : calculate(value);
            },
            [compiled],
        );
    switch (operator) {
        case "NOT":
            return known((value) => truth(!isTrue(value)));
        case "-":
            return known((value) => {
                const number = numberOf(value);
                return typeof number === "bigint" && !fitsInteger(-number) ? -Number(number) : -number;
            });
        case "~":
            return known((value) => ~integerOf(value));
        case "+":
            // It changes nothing but that the column is an expression now.
            return { ...compiled, affinity: "none" };
    }
}

function compileBinary({ operator, ...sides }: Of<"binary">, context: Context): Compiled {
    const left = compile(sides.left, context);
    // A number that is too long for SQL is a real one where it divides, so that what comes of it has its decimals.
    const divisor = operator === "/" && sides.right.kind === "value" ? sides.right.value : undefined;
    const right = divisor === undefined ? compile(sides.right, context) : working(() => divisor);
    return working(calculation(operator, left, right), [left, right]);
}

/** What works out an operator between two values. */
function calculation(operator: Of<"binary">["operator"], left: Compiled, right: Compiled): (row: Row) => Cell {
    switch (operator) {
        case "AND":
            return (row) => {
                const first = isTrue(left.run(row));
                if (first === false) return 0n;
                const second = isTrue(right.run(row));
                return second === false ? 0n : truth(first && second);
            };
        case "OR":
            return (row) => {
                const first = isTrue(left.run(row));
                if (first === true) return 1n;
                const second = isTrue(right.run(row));
                return second === true ? 1n : truth(first === null ? null : second);
            };
        case "=":
            return comparison(left, right, (order) => order === 0);
        case "<>":
            return comparison(left, right, (order) => order !== 0);
        case "<":
            return comparison(left, right, (order) => order < 0);
        case "<=":
            return comparison(left, right, (order) => order <= 0);
        case ">":
            return comparison(left, right, (order) => order > 0);
        case ">=":
            return comparison(left, right, (order) => order >= 0);
        case "IS": {
            const convert = converter(comparingOf(left, right));
            return (row) => truth(compare(convert(left.run(row)), convert(right.run(row))) === 0);
        }
        default: {
            const calculate = OPERATORS[operator];
            if (!calculate) throw new TypeError(`Nothing is written for ${operator}`);
            return (row) => calculate(left.run(row), right.run(row));
        }
    }
}

/** How two expressions are compared. What COLLATE says goes first, and then what the left side says. */
export function comparingOf(left: Compiled, right: Compiled): Comparing {
    const named = [left, right].find((side) => side.isCollated) ?? [left, right].find((side) => side.collation);
    return { affinity: sharedAffinity(left.affinity, right.affinity), collation: named?.collation ?? "BINARY" };
}

function comparison(left: Compiled, right: Compiled, holds: (order: number) => boolean): (row: Row) => Cell {
    const order = comparer(comparingOf(left, right));
    return (row) => {
        const found = order(left.run(row), right.run(row));
        return found === null ? null : truth(holds(found));
    };
}

function compileBetween({ of, from, to }: Of<"between">, context: Context): Compiled {
    const value = compile(of, context);
    const least = compile(from, context);
    const most = compile(to, context);
    const toLeast = comparer(comparingOf(value, least));
    const toMost = comparer(comparingOf(value, most));
    const holds = (row: Row): Cell => {
        const found = value.run(row);
        const above = toLeast(found, least.run(row));
        const below = toMost(found, most.run(row));
        if ((above !== null && above < 0) || (below !== null && below > 0)) return 0n;
        return above === null || below === null ? null : 1n;
    };
    return working(holds, [value, least, most]);
}

function compileLike({ how, of, pattern, escape }: Of<"like">, context: Context): Compiled {
    const text = compile(of, context);
    const like = compile(pattern, context);
    const escaping = escape && compile(escape, context);
    // The pattern is the same for all rows as a rule, and is read once then.
    let known: { readonly like: Cell; readonly sign?: Cell; readonly fits: (text: string) => boolean } | undefined;
    const holds = (row: Row): Cell => {
        const value = text.run(row);
        const wanted = like.run(row);
        const sign = escaping?.run(row);
        if (value === null || wanted === null || sign === null) return null;
        if (known?.like !== wanted || known.sign !== sign) {
            const character = sign === undefined ? undefined : textOf(sign);
            const fits = how === "GLOB" ? globbing(textOf(wanted)) : likeness(textOf(wanted), character);
            known = { like: wanted, sign, fits };
        }
        return truth(known.fits(textOf(value)));
    };
    return working(holds, [like, text]);
}

function compileInQuery({ of, query }: Of<"inQuery">, context: Context): Compiled {
    const value = compile(of, context);
    const planned = planInside(query, context, 1);
    const [column] = planned.columns;
    const convert = converter(comparingOf(value, { ...working(() => null), ...column }));
    const answer = answerTo(planned, [0], context, (rows, memory) => amongOf(rows, convert, memory));
    return working((row) => isAmong(convert(value.run(row)), answer()), [value]);
}

function compileIn({ of, list }: Of<"in">, context: Context): Compiled {
    const value = compile(of, context);
    const convert = converter({ affinity: value.affinity, collation: value.collation ?? "BINARY" });
    const keysFrom = (values: Cell[]) => {
        const converted = values.map(convert);
        // A long number is also found by the real one that it is for SQL.
        const keys = new Set([...converted, ...converted.map(inSql)].map(keyOf));
        return { keys, hasNull: keys.has(null) };
    };
    const compiled = list.map((one) => compile(one, context));
    // A list of plain values, which can be long, is the same for all rows.
    const always = list.every((one) => one.kind === "value") ? keysFrom(compiled.map((one) => one.run([]))) : undefined;
    const holds = (row: Row) =>
        isAmong(convert(value.run(row)), always ?? keysFrom(compiled.map((one) => one.run(row))));
    return working(holds, [value, ...compiled]);
}

function isAmong(value: Plain, { keys, hasNull }: Among): Cell {
    if (keys.size === 0) return 0n;
    if (value === null) return null;
    if (keys.has(keyOf(value))) return 1n;
    return hasNull ? null : 0n;
}

function compileExists({ query }: Of<"exists">, context: Context): Compiled {
    const answer = answerTo(planInside(query, context), [], context, async (rows) => {
        for await (const piece of rows) if (piece.length) return true;
        return false;
    });
    return working(() => truth(answer()));
}

/** A query that stands for a value: the first one of its first row. */
function compileQuery({ query }: Of<"query">, context: Context): Compiled {
    const planned = planInside(query, context, 1);
    const answer = answerTo(planned, [0], context, async (rows): Promise<Cell> => {
        for await (const [first] of rows) if (first) return first[0];
        return null;
    });
    // Such a value compares by no collation, even if its column has one.
    const { affinity, type } = planned.columns[0];
    return { run: answer, affinity, type };
}

function compileCase({ of, cases, otherwise }: Of<"case">, context: Context): Compiled {
    const value = of && compile(of, context);
    const compiled = cases.map(({ when, then }) => {
        const condition = compile(when, context);
        const holds = value ? comparison(value, condition, (order) => order === 0) : condition.run;
        return { condition, holds, then: compile(then, context) };
    });
    const last = otherwise && compile(otherwise, context);
    const choose = (row: Row): Cell => {
        for (const { holds, then } of compiled) if (isTrue(holds(row))) return then.run(row);
        return last ? last.run(row) : null;
    };
    const parts = [value, ...compiled.flatMap(({ condition, then }) => [condition, then]), last];
    return working(
        choose,
        parts.filter((part) => part !== undefined),
    );
}
