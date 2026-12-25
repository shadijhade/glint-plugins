// The files in a window, as a list under the names of its columns.

import { box, clipped, cornered, filled, type Room, roundOf } from "../../poster/look.ts";
import { type Frame } from "./frame.ts";
import { cardFill } from "./glass.ts";
import { kindOn } from "./hues.ts";
import { rowOf, weightsOf, wideIn, writeAt } from "./layout.ts";
import { folderAt, pageAt, signAt } from "./pictures.ts";
import { lineAt, lineRound, markedAt } from "./shapes.ts";
import { readOn, type Tone } from "./tones.ts";

/** What is in the folder. */
export interface File {
    readonly kind: string;
    readonly name: string;
    readonly date: string;
    readonly type: string;
    readonly size?: string;
    /** How long the bar behind its size is, for a large one. */
    readonly bar?: number;
}
const file = (kind: string, name: string, date: string, type: string, size?: string, bar?: number): File => {
    return { kind, name, date, type, size, bar };
};
export const FILES: readonly File[] = [
    file("folder", "Atlas", "Mar 9, 2026 5:40 PM", "File folder"),
    file("folder", "Harbor", "Mar 2, 2026 9:12 AM", "File folder"),
    file("folder", "Nimbus", "Feb 27, 2026 4:05 PM", "File folder"),
    file("image", "Bay at dawn.jpg", "Mar 11, 2026 6:21 AM", "JPG image", "4.6 MB", 0.12),
    file("document", "Brief.docx", "Mar 10, 2026 2:30 PM", "Word document", "38 KB"),
    file("sheet", "Budget.xlsx", "Mar 6, 2026 11:48 AM", "Excel sheet", "112 KB"),
    file("video", "Intro.mp4", "Mar 4, 2026 7:02 PM", "MP4 video", "38.4 MB", 1),
    file("audio", "Mixtape.mp3", "Jan 18, 2026 8:15 PM", "MP3 audio", "5.1 MB", 0.13),
    file("code", "site.ts", "Mar 11, 2026 3:33 PM", "TypeScript file", "12 KB"),
    file("archive", "Sources.zip", "Feb 14, 2026 1:20 PM", "ZIP archive", "21.7 MB", 0.57),
    file("pdf", "Terms.pdf", "Jan 5, 2026 10:00 AM", "PDF document", "240 KB"),
    file("text", "Notes.txt", "Mar 1, 2026 8:09 AM", "Text file", "3 KB"),
    file("slides", "Pitch.pptx", "Feb 20, 2026 9:44 AM", "PowerPoint file", "8.2 MB", 0.21),
];
/** The one of them that is selected. */
export const SELECTED = 3;

/** The names of the columns and a row for each file, as far as there is room. */
export function listIn(frame: Frame, room: Room): string {
    const { look, tones } = frame;
    const { style } = look;
    const { x, y, wide, high } = room;
    const tone = tones.files;
    const [, medium] = weightsOf(look);
    const right = x + wide;
    const columns = { dates: x + wide * 0.435, types: x + wide * 0.68, right };
    const heading = (text: string, at: number, color = tone.quiet) =>
        writeAt(look, text, at, y + 16, { size: 12, color, weight: medium });
    const isCards = style.rows === "cards";
    const tall = rowOf(look, 32) + (isCards ? 4 : 0);
    const air = isCards ? 2 : 1;
    const rows = FILES.filter((_, nth) => 32 + nth * tall < high).map((one, nth) => {
        const top = y + 32 + nth * tall + (isCards ? 2 : 0) + air;
        return rowIn(frame, one, nth, { x: x + 6, y: top, wide: wide - 12, high: tall - air * 2 }, columns);
    });
    const inside = { x, y: y + 32, wide, high: Math.max(0, high - 32) };
    return [
        heading("Name", x + 12, tone.text),
        signAt(frame, "chevron-up", x + 24 + wideIn(look, "Name", 12, medium), y + 16, tone.text, 12),
        heading("Date modified", columns.dates),
        heading("Type", columns.types),
        writeAt(look, "Size", right - 12, y + 16, { size: 12, color: tone.quiet, weight: medium, at: "right" }),
        lineAt(x, y + 31, wide, 1, tone.border),
        clipped(look, "rows", cornered(inside, [0, 0, 0, 0]), rows.join("")),
    ].join("");
}

/** The colors of a file, which are others where a whole color marks it. */
export const toneFor = ({ look, tones }: Frame, isCard: boolean, isSelected: boolean): Tone =>
    isSelected && look.style.marks === "solid" ? tones.mark : isCard ? tones.card : tones.files;

/** What color the name of a file is written in. */
export function inkFor(frame: Frame, kind: string, tone: Tone): string {
    const { names } = frame.look.style;
    const isColored = names === "kinds" || (names === "folders" && kind === "folder");
    return isColored ? readOn(kindOn(frame, tone, kind), tone.ground) : tone.text;
}

/** Where the columns begin, and where the last one ends. */
interface Columns {
    readonly dates: number;
    readonly types: number;
    readonly right: number;
}

function rowIn(frame: Frame, one: File, nth: number, room: Room, { dates, types, right }: Columns): string {
    const { look, tones } = frame;
    const { style, theme } = look;
    const { x, y, wide, high } = room;
    const isSelected = nth === SELECTED;
    const isCard = style.rows === "cards";
    const on = isCard ? tones.card : tones.files;
    const tone = toneFor(frame, isCard, isSelected);
    const round = roundOf(look, "Rows", 6);
    const isStriped = theme.stripes && nth % 2 === 1 && !isCard && !isSelected;
    const middle = y + high / 2;
    const { kind, name, date, type, size, bar } = one;
    // In a wide font the days are said without the time.
    const isLong = wideIn(look, "Mar 11, 2026 6:21 AM", 12.5) > types - dates - 10;
    const quiet = { size: 12.5, color: tone.quiet };
    return [
        isCard ? box(x, y, wide, high, round, cardFill(look, on.card)) : "",
        isCard && !isSelected ? lineRound(room, round, on.line) : "",
        isStriped ? box(x, y, wide, high, round, filled(tone.hover[0], tone.hover[1] / 2)) : "",
        isSelected ? markedAt(look, room, on, tones.mark, on.selected, round) : "",
        // There also in a window without lines, as whoever asks for ruled rows means these.
        style.rows === "ruled"
            ? lineAt(x, y + high, wide, 1, tones.files.line[1] > 0 ? tones.files.line : [tones.files.text, 0.09])
            : "",
        kind === "folder"
            ? folderAt(frame, tone, x + 6, middle - 9, 18)
            : pageAt(frame, tone, x + 6, middle - 9, 18, kind),
        writeAt(look, name, x + 33, middle, { color: inkFor(frame, kind, tone), room: dates - x - 42 }),
        writeAt(look, isLong ? date.replace(/ 2026.*/, " 2026") : date, dates, middle, quiet),
        writeAt(look, type, types, middle, { ...quiet, room: right - types - 78 }),
        bar
            ? box(
                  right - 11 - 84 * bar,
                  middle - 9,
                  84 * bar,
                  18,
                  roundOf(look, "Controls", 4),
                  filled(tone.text, 0.07),
              )
            : "",
        size ? writeAt(look, size, right - 16, middle, { ...quiet, at: "right" }) : "",
    ].join("");
}
