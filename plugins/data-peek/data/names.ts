// Names for columns and tables, where a file has none or the same one twice.

/** Makes each of the names another one: "size", "size_2". */
export function unique(names: readonly string[]): string[] {
    const taken = new Set<string>();
    return names.map((name) => {
        let free = name;
        for (let number = 2; taken.has(free); number += 1) free = `${name}_${number}`;
        taken.add(free);
        return free;
    });
}

/** What a file is called in a question: "Sales 2024 (new)" is "Sales_2024_new", so that it needs no quotes. */
export const shortName = (stem: string): string =>
    stem.replace(/[^\p{L}\p{M}\p{N}]+/gu, "_").replace(/^_+(?=.)|(?<=.)_+$/g, "");

/** The name of a file for a table, without what Windows allows in none. */
export function fileName(name: string): string {
    const allowed = name.replace(/[\\/:*?"<>|\p{Cc}]/gu, "_").slice(0, 100);
    const free = allowed.toWellFormed().replace(/[. ]+$/, "");
    return /^(?:(?:con|prn|aux|nul|com\d|lpt\d)(?:\..*)?)?$/i.test(free) ? `_${free}` : free;
}

/** The name of a column by its place, the first of which is 0. */
export const nameAt = (place: number): string => `column${place + 1}`;
