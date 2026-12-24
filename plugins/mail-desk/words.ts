// What Mail Desk says to the person.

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
    "{n} messages": { one: "{n} message", other: "{n} messages" },
    "{n} problems": { one: "{n} problem", other: "{n} problems" },
    "Save {n} files": { one: "Save {n} file", other: "Save {n} files" },
    "Save {n} messages": { one: "Save {n} message", other: "Save {n} messages" },
    "Rename {n} messages": { one: "Rename {n} message", other: "Rename {n} messages" },
    "{n} files are saved beside “{name}”": {
        one: "{n} file is saved beside “{name}”",
        other: "{n} files are saved beside “{name}”",
    },
    "{n} files are saved in “{folder}”": {
        one: "{n} file is saved in “{folder}”",
        other: "{n} files are saved in “{folder}”",
    },
    "{n} messages are saved in “{folder}”": {
        one: "{n} message is saved in “{folder}”",
        other: "{n} messages are saved in “{folder}”",
    },
    "{n} copies of the same files are left out": {
        one: "{n} copy of the same file is left out",
        other: "{n} copies of the same files are left out",
    },
    "{n} messages are renamed": { one: "{n} message is renamed", other: "{n} messages are renamed" },
    "{n} files are written": { one: "{n} file is written", other: "{n} files are written" },
    "{n} files stay as they are": { one: "{n} file stays as it is", other: "{n} files stay as they are" },
    "{n} pictures from the web are left out. Loading them tells the sender that you read the message": {
        one: "{n} picture from the web is left out. Loading it tells the sender that you read the message",
        other: "{n} pictures from the web are left out. Loading them tells the sender that you read the message",
    },
    "{n} days before the end of the month": {
        one: "{n} day before the end of the month",
        other: "{n} days before the end of the month",
    },
};

/** Says a sentence of the plugin's in the language that Glint has. */
export const say = words({ en, ar, de, es, he, pl, "pt-BR": ptBR, ru, tr, "zh-CN": zhCN });
