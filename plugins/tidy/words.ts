// What Tidy says to the person across all ten Glint languages.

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

/** Sentences whose English form differs between singular and plural. */
export const en = {
    "{n} changes applied (press Ctrl+Z in Glint to undo)": {
        one: "{n} change applied (press Ctrl+Z in Glint to undo)",
        other: "{n} changes applied (press Ctrl+Z in Glint to undo)",
    },
    "{n} moves": { one: "{n} move", other: "{n} moves" },
    "{n} renames": { one: "{n} rename", other: "{n} renames" },
    "Added {n} starter rules": { one: "Added {n} starter rule", other: "Added {n} starter rules" },
    "Apply {n} changes…": { one: "Apply {n} change…", other: "Apply {n} changes…" },
    "Imported {n} rules": { one: "Imported {n} rule", other: "Imported {n} rules" },
    "Installer older than {n} days": {
        one: "Installer older than {n} day",
        other: "Installer older than {n} days",
    },
    "Sweep all Tidy Desks ({n} changes)": {
        one: "Sweep all Tidy Desks ({n} change)",
        other: "Sweep all Tidy Desks ({n} changes)",
    },
    "Tidy {name} ({n} changes)": {
        one: "Tidy {name} ({n} change)",
        other: "Tidy {name} ({n} changes)",
    },
};

export const say = words({ en, ar, de, es, he, pl, "pt-BR": ptBR, ru, tr, "zh-CN": zhCN });
