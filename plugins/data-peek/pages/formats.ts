// What a table can be written as, for the person to choose.

import { type Block, store, ui } from "glint";
import { type Format, FORMATS, typeOf } from "../data/write.ts";
import { say } from "../words.ts";

/** Where the last choice is kept. */
const KEY = "format";

/** The format that was chosen last, or a usual one. Nobody needs a file in the type that it has already. */
export async function usualFormat(type?: string): Promise<Format> {
    const last: unknown = await store.get(KEY);
    const all = [...FORMATS.filter((format) => format === last), ...FORMATS];
    return all.find((format) => typeOf(format) !== type) ?? "csv";
}

export function formatField(label: string, format: Format, change: (to: Format) => void): Block {
    const labels: Record<Format, string> = {
        csv: "CSV",
        excel: say("CSV for Excel"),
        json: "JSON",
        jsonl: say("JSON lines"),
        tsv: say("TSV, with tabs"),
    };
    const of = FORMATS.map((value) => ({ value, label: labels[value] }));
    const kept = async (to: Format) => {
        change(to);
        await store.set(KEY, to);
    };
    return ui.choice(label, format, of, { id: "format", change: kept });
}
