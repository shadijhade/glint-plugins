// What Picture Workshop says to the person.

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
    "Resize and convert {n} pictures": {
        one: "Resize and convert a picture",
        other: "Resize and convert {n} pictures",
    },
    "Make {n} pictures": { one: "Make the picture", other: "Make {n} pictures" },
    "{n} pictures are made": { one: "The picture is made", other: "{n} pictures are made" },
    "{made} of {n} pictures are made": {
        one: "The picture isn't made",
        other: "{made} of {n} pictures are made",
    },
    "Make {n} pictures smaller": { one: "Make {n} picture smaller", other: "Make {n} pictures smaller" },
    "It has only {n} pixels on its longest side, so the large icons are soft": {
        one: "It has only {n} pixel, so the icons are soft",
        other: "It has only {n} pixels on its longest side, so the large icons are soft",
    },
    "Make {n} sheets": { one: "Make the sheet", other: "Make {n} sheets" },
    "{n} sheets are made": { one: "The sheet is made", other: "{n} sheets are made" },
    "Mark {n} pictures": { one: "Mark the picture", other: "Mark {n} pictures" },
};

/** Says a sentence of the plugin's in the language that Glint has. */
export const say = words({ en, ar, de, es, he, pl, "pt-BR": ptBR, ru, tr, "zh-CN": zhCN });
