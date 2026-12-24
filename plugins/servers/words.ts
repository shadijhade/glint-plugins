// What Servers & Buckets says to the person.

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
    "{n} files and folders so far": {
        one: "{n} file or folder so far",
        other: "{n} files and folders so far",
    },
    "{n} files so far": { one: "{n} file so far", other: "{n} files so far" },
    "{n} files are in “{folder}”": { one: "{n} file is in “{folder}”", other: "{n} files are in “{folder}”" },
    "{n} files sent to “{server}”": { one: "{n} file sent to “{server}”", other: "{n} files sent to “{server}”" },
    "{n} files were there already": { one: "{n} file was there already", other: "{n} files were there already" },
};

/** Says a sentence of the plugin's in the language that Glint has. */
export const say = words({ en, ar, de, es, he, pl, "pt-BR": ptBR, ru, tr, "zh-CN": zhCN });
