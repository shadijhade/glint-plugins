// What the Theme Studio says to the person.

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
    "{n} things are hard to read": { one: "One thing is hard to read", other: "{n} things are hard to read" },
    "There is room for {n} stickers": { one: "There is room for one sticker", other: "There is room for {n} stickers" },
};

/** Says a sentence of the plugin's in the language that Glint has. */
export const say = words({ en, ar, de, es, he, pl, "pt-BR": ptBR, ru, tr, "zh-CN": zhCN });
