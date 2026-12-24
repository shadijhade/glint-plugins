// What Projects says to the person.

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
    "{folder}: {n} files so far": { one: "{folder}: {n} file so far", other: "{folder}: {n} files so far" },
    "{n} of {all} projects have work that isn't on a server yet.": {
        one: "{n} of {all} projects has work that isn't on a server yet.",
        other: "{n} of {all} projects have work that isn't on a server yet.",
    },
};

/** Says a sentence of the plugin's in the language that Glint has. */
export const say = words({ en, ar, de, es, he, pl, "pt-BR": ptBR, ru, tr, "zh-CN": zhCN });
