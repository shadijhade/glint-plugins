// Joins two sides of FROM. The one that ends first is held in memory, and the other goes by.

import type { Memory } from "../data/memory.ts";
import { inPieces, PIECE } from "../data/table.ts";
import { type Row, type Rows, weightOf } from "../data/values.ts";
import { type Condition, filtered, isQuick, ready, type Side } from "./conditions.ts";
import { hold, type KeyFor, keyOfSides } from "./held.ts";
import { isTrue } from "./numbers.ts";
import type { Place, Question } from "./plan.ts";
import type { JoinKind } from "./syntax.ts";

/** One side of a join: its tables, and what gives its rows. The values of the other side are missing in them. */
type JoinSide = { readonly places: ReadonlySet<Place>; readonly rows: () => Rows };

/** After how many pairs of rows the person can stop a join. */
const PAIRS = 1 << 14;

export function join(
    how: JoinKind,
    left: JoinSide,
    right: JoinSide,
    on: readonly Condition[],
    question: Question,
): () => Rows {
    const equalities = on.flatMap((condition) => sidesOf(condition, left.places, right.places) ?? []);
    const rest = on.filter((condition) => !sidesOf(condition, left.places, right.places));
    const keysOf = (sides: readonly Side[]) => (sides.length ? keyOfSides(sides) : undefined);
    const ofLeft = { ...left, keyOf: keysOf(equalities.map((pair) => pair.left)), isKept: "left full".includes(how) };
    const ofRight = {
        ...right,
        keyOf: keysOf(equalities.map((pair) => pair.right)),
        isKept: "right full".includes(how),
    };
    return () => joined(ofLeft, ofRight, rest, question);
}

/** The two sides of an equality, if one of them is on each side of the join. */
function sidesOf({ sides }: Condition, left: ReadonlySet<Place>, right: ReadonlySet<Place>) {
    if (!sides) return undefined;
    const [first, second] = sides;
    const isBetween = (a: Side, b: Side) => a.uses.isSubsetOf(left) && b.uses.isSubsetOf(right);
    if (isBetween(first, second)) return { left: first, right: second };
    return isBetween(second, first) ? { left: second, right: first } : undefined;
}

/**
 * A side with what finds its rows, if there is an equality, and whether those stay that have none on the other side.
 */
type Joining = JoinSide & { readonly keyOf?: KeyFor; readonly isKept: boolean };

async function* joined(left: Joining, right: Joining, rest: readonly Condition[], question: Question): Rows {
    const sides = [right, left].map((side) => read(side, question));
    try {
        await ready(rest.map(({ context }) => context));
        const still = await readShorter(sides);
        const [moving] = sides.filter((side) => side !== still);
        const rows = still.pieces.splice(0).flat();
        const held = hold(rows, still.memory, still.keyOf);
        const isMatched = new Uint8Array(rows.length);
        const slots = [...still.places].flatMap((place) => place.slots);
        const [quick, slow] = [rest.filter(isQuick), rest.filter((condition) => !isQuick(condition))];
        let pairs = 0;

        /** Puts a row together with those that it belongs to. */
        async function match(row: Row, found: Row[]): Promise<void> {
            const both = row.slice();
            const before = found.length;
            for (let index = held.first(moving.keyOf?.(row)); index >= 0; index = held.next(index)) {
                pairs += 1;
                if (pairs % PAIRS === 0) await question.pause();
                for (const slot of slots) both[slot] = rows[index][slot];
                if (!quick.every(({ holds }) => isTrue(holds.run(both)))) continue;
                if (slow.length && (await filtered([both], slow)).length === 0) continue;
                isMatched[index] = 1;
                found.push(both.slice());
            }
            if (found.length === before && moving.isKept) found.push(row);
        }

        let found: Row[] = [];
        for await (const piece of goingOn(moving)) {
            for (const row of piece) {
                await match(row, found);
                if (found.length < PIECE) continue;
                yield found;
                found = [];
            }
        }
        yield found;
        if (still.isKept) yield* inPieces(rows.filter((_, index) => !isMatched[index]));
    } finally {
        for (const { memory, next } of sides) {
            memory.clear();
            // Where the rows of a side aren't read to their end, what gives them has to hear of that.
            await next.return?.();
        }
    }
}

/** A side while it is read, with the pieces that have come so far. */
type Reading = Joining & { readonly next: AsyncIterator<Row[]>; readonly pieces: Row[][]; readonly memory: Memory };

const read = (side: Joining, question: Question): Reading => ({
    ...side,
    next: side.rows()[Symbol.asyncIterator](),
    pieces: [],
    memory: question.memory(),
});

/** Reads the sides by turns until one has ended, and gives that one. */
async function readShorter(sides: readonly Reading[]): Promise<Reading> {
    for (;;) {
        for (const side of sides) {
            const { done, value } = await side.next.next();
            if (done) return side;
            side.pieces.push(value);
            for (const row of value) side.memory.grow(weightOf(row));
        }
    }
}

/** What has come of a side already, and all that still comes. */
async function* goingOn({ next, pieces, memory }: Reading): Rows {
    for (let piece = pieces.shift(); piece; piece = pieces.shift()) yield piece;
    memory.clear();
    for (let piece = await next.next(); !piece.done; piece = await next.next()) yield piece.value;
}
