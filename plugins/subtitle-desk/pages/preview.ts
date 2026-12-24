// The preview: the subtitles as a table, with what is wrong in them.

import { type Look, type Page, ui } from "glint";
import { openSubtitles } from "../subtitles/file.ts";
import { say } from "../words.ts";
import { columns, MOST_ROWS, rowsOf, summary } from "./cues.ts";

export async function cues({ item }: Look): Promise<Page> {
    const rows = rowsOf((await openSubtitles(item)).subtitles);
    if (rows.length === 0) return ui.page(item.name, ui.note(say("There are no subtitles in it")));
    return ui.page(
        item.name,
        ui.plain(summary(rows)),
        ui.table(columns(), rows.slice(0, MOST_ROWS), { id: "cues", total: rows.length }),
    );
}
