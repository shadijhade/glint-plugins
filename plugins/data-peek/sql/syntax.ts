// What a question is made of, once it is read.

import type { Collation } from "../data/table.ts";
import type { Plain } from "../data/values.ts";

export type Operator =
    | "OR"
    | "AND"
    | "="
    | "<>"
    | "IS"
    | "<"
    | "<="
    | ">"
    | ">="
    | "&"
    | "|"
    | "<<"
    | ">>"
    | "+"
    | "-"
    | "*"
    | "/"
    | "%"
    | "||"
    | "->"
    | "->>";

/**
 * Something that has a value for each row. `at` is where it stands in the question. A whole number of more than 64 bits
 * is a real one for SQL, and stands in `long` with all of its digits, as some files have such numbers.
 */
export type Expression = { readonly at: number } & (
    | { readonly kind: "value"; readonly value: Plain; readonly long?: bigint }
    | { readonly kind: "column"; readonly table?: string; readonly name: string; readonly isQuoted: boolean }
    | { readonly kind: "unary"; readonly operator: "NOT" | "-" | "+" | "~"; readonly of: Expression }
    | { readonly kind: "binary"; readonly operator: Operator; readonly left: Expression; readonly right: Expression }
    | { readonly kind: "truth"; readonly of: Expression; readonly is: boolean }
    | { readonly kind: "between"; readonly of: Expression; readonly from: Expression; readonly to: Expression }
    | {
          readonly kind: "like";
          readonly how: "LIKE" | "GLOB";
          readonly of: Expression;
          readonly pattern: Expression;
          readonly escape?: Expression;
      }
    | { readonly kind: "in"; readonly of: Expression; readonly list: readonly Expression[] }
    | { readonly kind: "inQuery"; readonly of: Expression; readonly query: Query }
    | { readonly kind: "exists"; readonly query: Query }
    | { readonly kind: "query"; readonly query: Query }
    | {
          readonly kind: "case";
          readonly of?: Expression;
          readonly cases: readonly { readonly when: Expression; readonly then: Expression }[];
          readonly otherwise?: Expression;
      }
    | { readonly kind: "cast"; readonly of: Expression; readonly to: string }
    | { readonly kind: "collate"; readonly of: Expression; readonly collation: Collation }
    | Call
);

/** A function with what it is given. An aggregate function can have more: `count(DISTINCT a) FILTER (WHERE b)`. */
export type Call = {
    readonly at: number;
    readonly kind: "call";
    /** As it stands in the question. What stands there twice is worked out once. */
    readonly text: string;
    readonly name: string;
    readonly values: readonly Expression[];
    readonly isStar: boolean;
    readonly isDistinct: boolean;
    readonly order: readonly Order[];
    readonly where?: Expression;
};

/** What the rows are ordered by. */
export type Order = {
    readonly value: Expression;
    readonly isDescending: boolean;
    readonly nulls?: "first" | "last";
};

/** One SELECT, or several that UNION and the like put together. */
export type Query = {
    readonly at: number;
    readonly with: readonly Named[];
    readonly first: Select;
    readonly more: readonly { readonly how: Union; readonly select: Select }[];
    readonly order: readonly Order[];
    readonly limit?: Expression;
    readonly offset?: Expression;
};

export type Union = "UNION" | "UNION ALL" | "INTERSECT" | "EXCEPT";

/** A query that has a name for the ones behind it: `WITH name (columns) AS (query)`. */
export type Named = {
    readonly at: number;
    readonly name: string;
    readonly columns?: readonly string[];
    readonly query: Query;
};

export type Select = {
    readonly at: number;
    readonly isDistinct: boolean;
    readonly results: readonly Result[];
    readonly from?: From;
    readonly where?: Expression;
    readonly group: readonly Expression[];
    readonly having?: Expression;
};

/** A column of the answer, or all columns that a table has. */
export type Result =
    | { readonly kind: "one"; readonly value: Expression; readonly name: string; readonly isNamed: boolean }
    | { readonly kind: "all"; readonly at: number; readonly table?: string };

/** A row of VALUES. */
export type Given = { readonly at: number; readonly values: readonly Expression[] };

export type JoinKind = "inner" | "left" | "right" | "full";

export type From = { readonly at: number } & (
    | { readonly kind: "table"; readonly file?: string; readonly name: string; readonly alias?: string }
    | { readonly kind: "query"; readonly query: Query; readonly alias?: string }
    /** The rows of VALUES. They are a table that stands in the question itself. */
    | { readonly kind: "values"; readonly rows: readonly Given[] }
    | {
          readonly kind: "join";
          readonly how: JoinKind;
          readonly left: From;
          readonly right: From;
          readonly on?: Expression;
          readonly using?: readonly string[];
          readonly isNatural: boolean;
      }
);
