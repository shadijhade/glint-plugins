// What PDF Desk says to the person.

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
    "{name} (pages {list})": { one: "{name} (page {list})", other: "{name} (pages {list})" },
    "There are only {n} pages, and no page {page}": {
        one: "There is only one page, and no page {page}",
        other: "There are only {n} pages, and no page {page}",
    },
    "Make {n} files": { one: "Make {n} file", other: "Make {n} files" },
    "{n} files are written": { one: "{n} file is written", other: "{n} files are written" },
    "{n} copies are written": { one: "The copy is written", other: "{n} copies are written" },
    "{n} files are changed": { one: "The file is changed", other: "{n} files are changed" },
};

/** Says a sentence of the plugin's in the language that Glint has. */
export const say = words({ en, ar, de, es, he, pl, "pt-BR": ptBR, ru, tr, "zh-CN": zhCN });
