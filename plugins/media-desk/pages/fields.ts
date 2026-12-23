// What several pages have on them.

import { ui, type Column, type Content, type TableOptions, type Value } from "glint";
import type { Clip } from "../ffmpeg/clip.ts";
import type { Quality } from "../ffmpeg/encoders.ts";
import { takenAlong } from "../ffmpeg/sounds.ts";
import { areTooMany, chaptersOf, type Piece } from "../making/pieces.ts";
import { say } from "../words.ts";

export function qualityField(quality: Quality, change: (quality: Quality) => unknown): Content {
    const of = [
        { value: "high" as const, label: say("High") },
        { value: "good" as const, label: say("Good") },
        { value: "small" as const, label: say("Small files") },
    ];
    return ui.choice(say("Quality"), quality, of, { id: "quality", change });
}

/** Says it when chapters are lost, because there are too many for one of the new `files`. Each is made of pieces. */
export function chaptersNote(files: readonly (readonly Piece[])[]): Content {
    const isLost = files.some((pieces) => areTooMany(chaptersOf(pieces)));
    return isLost && ui.note(say("There are too many chapters for a new file. It gets none of them"), "warn");
}

/** Says it when a sound of the `clip` is encoded anew, though all else is copied into a file of the same type. */
export function soundNote({ file, sounds }: Clip): Content {
    const isCopied = sounds.every((sound) => takenAlong(sound, file.type).c === "copy");
    return !isCopied && ui.note(say("The sound is encoded anew, as ffmpeg can't copy this kind into an AVI"));
}

interface ColumnOf<Row> extends Column<Row> {
    value(row: Row): Value;
}

/** A table without those of the columns in which no row has anything. */
export function shortTable<Row>(
    columns: readonly ColumnOf<Row>[],
    rows: readonly Row[],
    options?: TableOptions<Row>,
): Content {
    const isUsed = ({ value }: ColumnOf<Row>) => rows.some((row) => (value(row) ?? "") !== "");
    return ui.table(columns.filter(isUsed), rows, options);
}
