// What Photo Facts says to the person.

import { words } from "glint";
import type { Size } from "./photo/found.ts";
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
    "Change {n} files": { one: "Change {n} file", other: "Change {n} files" },
    "Change {n} photos": { one: "Change {n} photo", other: "Change {n} photos" },
    "Move {n} files": { one: "Move {n} file", other: "Move {n} files" },
    "Name {n} files by date": { one: "Name {n} file by date", other: "Name {n} files by date" },
    "Rename {n} files": { one: "Rename {n} file", other: "Rename {n} files" },
    "Save {n} copies": { one: "Save {n} copy", other: "Save {n} copies" },
    "Sort {n} files into folders": { one: "Sort {n} file into a folder", other: "Sort {n} files into folders" },
    "{n} copies are written": { one: "{n} copy is written", other: "{n} copies are written" },
    "{n} files are changed": { one: "{n} file is changed", other: "{n} files are changed" },
    "{n} files are moved": { one: "{n} file is moved", other: "{n} files are moved" },
    "{n} files are renamed": { one: "{n} file is renamed", other: "{n} files are renamed" },
    "{n} files aren't photos that can be read here": {
        one: "{n} file isn't a photo that can be read here",
        other: "{n} files aren't photos that can be read here",
    },
    "{n} files could not be done": { one: "{n} file could not be done", other: "{n} files could not be done" },
    "{n} files don't say when they were taken, and stay as they are": {
        one: "{n} file doesn't say when it was taken, and stays as it is",
        other: "{n} files don't say when they were taken, and stay as they are",
    },
    "{n} knots": { one: "{n} knot", other: "{n} knots" },
    "{n} photos are changed": { one: "{n} photo is changed", other: "{n} photos are changed" },
    "{n} photos have parts that can't be read here. They go with everything": {
        one: "{n} photo has parts that can't be read here. They go with everything",
        other: "{n} photos have parts that can't be read here. They go with everything",
    },
    "{n} photos don't say when they were taken": {
        one: "{n} photo doesn't say when it was taken",
        other: "{n} photos don't say when they were taken",
    },
    "{n} raw photos can only lose the place": {
        one: "{n} raw photo can only lose the place",
        other: "{n} raw photos can only lose the place",
    },
};

/** Says a sentence of the plugin's in the language that Glint has. */
export const say = words({ en, ar, de, es, he, pl, "pt-BR": ptBR, ru, tr, "zh-CN": zhCN });

/** "6000 × 4000". */
export const sizeText = ({ width, height }: Size): string => `${width} × ${height}`;
