// Starts the plugin with files of a person, for the tests of its pages.

import { type FileData, type Glint, type Page, startGlint } from "glint/test";
import plugin from "../main.ts";
import manifest from "../plugin.json" with { type: "json" };

/** Where the files are. */
export const at = (name: string): string => `C:\\data\\${name}`;

/** Glint with the plugin and some files, by their names. */
export function started(files: Record<string, FileData>, more?: { region: string; decimal: string }): Promise<Glint> {
    const all = Object.entries(files).map(([name, data]) => [at(name), { data }]);
    return startGlint({ plugin, manifest, files: Object.fromEntries(all), ...more });
}

/** What the person can choose in a field. */
export function choicesIn(page: Page, label: string): string[] {
    const fields: { label: string; of: { label: string }[] }[] = page.blocks.flatMap(({ form = [] }) => form);
    return fields.find((field) => field.label === label)?.of.map((choice) => choice.label) ?? [];
}

/** The rows of each table on a page, by the titles of their columns. */
export function tablesIn(page: Page): Record<string, unknown[][]> {
    const tables: { columns: { title: string }[]; rows: unknown[][] }[] = page.blocks.flatMap(
        ({ table = [] }) => table,
    );
    return Object.fromEntries(tables.map(({ columns, rows }) => [columns.map(({ title }) => title).join(), rows]));
}
