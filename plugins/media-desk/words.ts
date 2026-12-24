// What Media Desk says to the person.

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
    "What is in {n} files": { one: "What is in {n} file", other: "What is in {n} files" },
    "Save {n} copies without tags": { one: "Save a copy without tags", other: "Save {n} copies without tags" },
    "Join {n} files": { one: "Join {n} file", other: "Join {n} files" },
    "The sound of {n} files": { one: "The sound of {n} file", other: "The sound of {n} files" },
    "There is no sound in them. To put one in, choose them together with a file of sound, and then this command": {
        one: "There is no sound in it. To put one in, choose it together with a file of sound, and then this command",
        other: "There is no sound in them. To put one in, choose them together with a file of sound, and then this command",
    },
    "{n} channels": { one: "{n} channel", other: "{n} channels" },
    "Convert {n} files": { one: "Convert {n} file", other: "Convert {n} files" },
    "Make {n} videos smaller": { one: "Make {n} video smaller", other: "Make {n} videos smaller" },
    "{n} files are made": { one: "The file is made", other: "{n} files are made" },
    "{made} of {n} files are made": { one: "The file isn't made", other: "{made} of {n} files are made" },
};

/** Says a sentence of the plugin's in the language that Glint has. */
export const say = words({ en, ar, de, es, he, pl, "pt-BR": ptBR, ru, tr, "zh-CN": zhCN });
