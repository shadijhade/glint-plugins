// Functions in expressions: those that give a value for others, and those that say something about all rows of a group.

import { type Cell, compare, type Row } from "../data/values.ts";
import { say } from "../words.ts";
import { AGGREGATES, inOrder, onlyOnce } from "./aggregates.ts";
import { compile } from "./compile.ts";
import { FUNCTIONS } from "./functions.ts";
import { Mistake } from "./mistake.ts";
import { borrow, nameLike } from "./names.ts";
import { converter } from "./numbers.ts";
import { keyer, orderOf } from "./order.ts";
import { type Compiled, type Context, newContext, working } from "./plan.ts";
import type { Call } from "./syntax.ts";

export function compileCall(call: Call, context: Context): Compiled {
    const { at, name, values, isStar, isDistinct, order, where } = call;
    const aggregate = AGGREGATES.get(name);
    // With several values, min() and max() compare these.
    if (aggregate && (values.length < 2 || !FUNCTIONS.has(name))) {
        const owner = ownerOf(call, context);
        const compiled = compileAggregate(call, owner);
        return owner === context ? compiled : borrow(compiled, owner, context);
    }

    const scalar = FUNCTIONS.get(name);
    if (!scalar) throw unknownFunction(at, name);
    if (isStar || isDistinct || order.length || where) {
        const sentence = "*, DISTINCT, ORDER BY and FILTER stand only in functions such as {example}";
        throw new Mistake(at, say(sentence, { example: "count()" }));
    }
    checkNumber(call, scalar);
    const compiled = values.map((value) => compile(value, context));
    const compareValues = orderAs(compiled);
    const run = (row: Row): Cell =>
        scalar.run(
            compiled.map((value) => value.run(row)),
            compareValues,
        );
    return working(run, compiled);
}

function unknownFunction(at: number, name: string): Mistake {
    const like = nameLike(name, [...FUNCTIONS.keys(), ...AGGREGATES.keys()]);
    if (like) return new Mistake(at, say("There is no function “{name}”. Is “{like}” meant?", { name, like }));
    return new Mistake(at, say("There is no function “{name}”", { name }));
}

/** The order of values as the first column among them has it. */
function orderAs(compiled: readonly Compiled[]) {
    const collation = compiled.find((value) => value.collation)?.collation ?? "BINARY";
    const convert = converter({ affinity: "none", collation });
    return (first: Cell, second: Cell): number => compare(convert(first), convert(second));
}

function checkNumber({ at, name, values: { length } }: Call, { least, most }: { least: number; most: number }): void {
    if (length >= least && length <= most) return;
    const called = `${name}()`;
    if (least === most) throw new Mistake(at, say("{name} takes {n} values", { name: called, n: least }));
    if (most === Infinity) throw new Mistake(at, say("{name} takes {n} values or more", { name: called, n: least }));
    throw new Mistake(at, say("{name} takes {least} to {most} values", { name: called, least, most }));
}

/**
 * The query whose rows an aggregate function gathers. In `SELECT (SELECT max(o.total)) FROM orders o` that is the outer
 * one: the function reads nothing else.
 */
function ownerOf({ values, order, where }: Call, context: Context): Context {
    const { scope, outer } = context;
    const reading = newContext(context, scope);
    for (const value of [...values, ...order.map((one) => one.value), ...(where ? [where] : [])])
        compile(value, reading);
    const { uses, borrowed } = reading;
    if (!outer || uses.size > 0 || borrowed.length === 0) return context;
    let owner = outer;
    while (owner.outer && !borrowed.some(({ from }) => from === owner.scope)) owner = owner.outer;
    return owner.gathers ? owner : context;
}

/** A function of all rows of a group. What it gives stands behind the values of the group's row. */
function compileAggregate(call: Call, context: Context): Compiled {
    const { at, text, name, values, isStar, isDistinct, order, where } = call;
    const { gathers, scope } = context;
    const aggregate = AGGREGATES.get(name);
    if (!gathers || !aggregate) {
        throw new Mistake(
            at,
            say("{name} can't stand here. It is known only in SELECT, HAVING and ORDER BY", { name: `${name}()` }),
        );
    }
    if (isStar && name !== "count") throw new Mistake(at, say("Only {name} takes a *", { name: "count()" }));
    if (!isStar) checkNumber(call, aggregate);
    const known = gathers.calls.find((other) => other.text === text);
    if (known) return known.result;

    const compiled = values.map((value) => compile(value, gathers.context));
    const orders = order.map(({ value }) => compile(value, gathers.context));
    const all = [...compiled, ...orders];
    const compareValues = orderAs(compiled);
    const compareRows = orderOf(order, orders, compiled.length);
    const index = gathers.calls.length;
    const result = working((row) => row[scope.width + index], compiled);
    gathers.calls.push({
        text,
        result,
        values: (row) => all.map((value) => value.run(row)),
        where: where && compile(where, gathers.context),
        gather(memory) {
            let gatherer = aggregate.gather(compareValues, memory);
            if (order.length) gatherer = inOrder(gatherer, compiled.length, compareRows, memory);
            return isDistinct ? onlyOnce(gatherer, keyer(compiled), memory) : gatherer;
        },
        isLeading: name === "min" || name === "max",
    });
    return result;
}
