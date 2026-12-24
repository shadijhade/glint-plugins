// What Data Peek says to the person.

import { words } from "glint";
import { ar } from "./words/ar.ts";
import { de } from "./words/de.ts";
import { es } from "./words/es.ts";
import { he } from "./words/he.ts";
import { pl } from "./words/pl.ts";
import { ptBR } from "./words/pt-BR.ts";
import { ru } from "./words/ru.ts";
import { tr } from "./words/tr.ts";
import { zhCN } from "./words/zh-CN.ts";

/** The sentences that are another for one than for many. All others are as the code has them. */
export const en = {
    "{name} ({n} rows)": { one: "{name} ({n} row)", other: "{name} ({n} rows)" },
    "All {n} rows are counted.": { one: "The only row is counted.", other: "All {n} rows are counted." },
    "The first {n} rows are counted.": {
        one: "The first row is counted.",
        other: "The first {n} rows are counted.",
    },
    "{n} rows read": { one: "{n} row read", other: "{n} rows read" },
    "{n} rows in {time} s": { one: "{n} row in {time} s", other: "{n} rows in {time} s" },
    "More than {n} rows": { one: "More than {n} row", other: "More than {n} rows" },
    "The {n} new files go beside the old ones.": {
        one: "The new file goes beside the old one.",
        other: "The new files go beside the old ones.",
    },
    "{name}: {n} rows": { one: "{name}: {n} row", other: "{name}: {n} rows" },
    "{n} files are made": { one: "The file is made", other: "{n} files are made" },
    "{made} of {n} files are made": { one: "The file isn't made", other: "{made} of {n} files are made" },
    "{n} lines above the table are left out": {
        one: "A line above the table is left out",
        other: "{n} lines above the table are left out",
    },
    "{n} lines aren't JSON and are left out. The first one is line {line}": {
        one: "Line {line} isn't JSON and is left out",
        other: "{n} lines aren't JSON and are left out. The first one is line {line}",
    },
    "{name} takes {n} values": { one: "{name} takes {n} value", other: "{name} takes {n} values" },
    "{name} takes {n} values or more": {
        one: "{name} takes {n} value or more",
        other: "{name} takes {n} values or more",
    },
    "{number} means the column with this number, and there are {n}": {
        one: "{number} means the column with this number, and there is only one",
        other: "{number} means the column with this number, and there are {n}",
    },
    "There is no table “{name}”. There are {names}": {
        one: "There is no table “{name}”. There is only {names}",
        other: "There is no table “{name}”. There are {names}",
    },
    "There is no column “{name}”. There are {names}": {
        one: "There is no column “{name}”. There is only {names}",
        other: "There is no column “{name}”. There are {names}",
    },
    "There is no file “{file}” here. There are {names}": {
        one: "There is no file “{file}” here. There is only {names}",
        other: "There is no file “{file}” here. There are {names}",
    },
    "Behind UNION, ORDER BY takes a column of the answer. There are {names}": {
        one: "Behind UNION, ORDER BY takes a column of the answer. There is only {names}",
        other: "Behind UNION, ORDER BY takes a column of the answer. There are {names}",
    },
    "There are {n} values here, and {first} in the first brackets": {
        one: "There is {n} value here, and {first} in the first brackets",
        other: "There are {n} values here, and {first} in the first brackets",
    },
    "This SELECT has {n} columns, and the first one has {first}": {
        one: "This SELECT has {n} column, and the first one has {first}",
        other: "This SELECT has {n} columns, and the first one has {first}",
    },
};

/** Says a sentence of the plugin's in the language that Glint has. */
export const say = words({ en, ar, de, es, he, pl, "pt-BR": ptBR, ru, tr, "zh-CN": zhCN });
