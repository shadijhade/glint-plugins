// What Font Desk says to the person across all ten Glint languages.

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
    "{n} files could not be read as fonts.": {
        one: "{n} file could not be read as a font.",
        other: "{n} files could not be read as fonts.",
    },
    "{n} glyphs": { one: "{n} glyph", other: "{n} glyphs" },
    "Apply {n} changes…": { one: "Apply {n} change…", other: "Apply {n} changes…" },
    "Compare {n} fonts": { one: "Compare {n} font", other: "Compare {n} fonts" },
    "Copy CSS for {n} fonts": { one: "Copy CSS for {n} font", other: "Copy CSS for {n} fonts" },
    "Font Audit ({n} fonts)": { one: "Font Audit ({n} font)", other: "Font Audit ({n} fonts)" },
    "Organize {n} fonts": { one: "Organize {n} font", other: "Organize {n} fonts" },
    "Organized {n} fonts (press Ctrl+Z in Glint to undo)": {
        one: "Organized {n} font (press Ctrl+Z in Glint to undo)",
        other: "Organized {n} fonts (press Ctrl+Z in Glint to undo)",
    },
    "Page {page} of {total} ({n} glyphs)": {
        one: "Page {page} of {total} ({n} glyph)",
        other: "Page {page} of {total} ({n} glyphs)",
    },
};

export const say = words({ en, ar, de, es, he, pl, "pt-BR": ptBR, ru, tr, "zh-CN": zhCN });
