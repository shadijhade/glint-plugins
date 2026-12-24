// All small pictures of a theme on one sheet, on the grounds that they are on in a window: large, so that one sees what
// they are, and as small as they are in a list, so that one sees whether that is still so.

import { drawingFor } from "../../poster/drawings.ts";
import { box, filled, painted, type Room } from "../../poster/look.ts";
import type { Frame } from "./frame.ts";
import { writeAt } from "./layout.ts";
import { folderAt, pageAt, placeAt } from "./pictures.ts";
import type { Tone } from "./tones.ts";

const FOLDERS = ["", "-home", "-desktop", "-documents", "-downloads", "-pictures", "-music", "-videos"];
const FILES = ["image", "video", "audio", "text", "sheet", "slides", "archive", "code"];
const PLACES = ["home", "recent", "gallery", "desktop", "documents", "downloads", "pictures", "music", "drive", "bin"];
/** The sizes that they have in a window: in the sidebar, in a list, and in heads. */
const SIZES = [16, 18, 24, 40, 52];

const LEFT = 24;

/** How large the sheet is. */
export const SHEET: Room = { x: 0, y: 0, wide: 1040, high: 424 };

export function iconsIn(frame: Frame): string {
    const { look, tones } = frame;
    const { files, rail } = tones;
    const folders = FOLDERS.filter((more) => !more || drawingFor(look, `folder${more}`));
    const label = (text: string, y: number, tone: Tone) =>
        writeAt(look, text, LEFT, y, { size: 12, color: tone.quiet });
    const step = (SHEET.wide - LEFT * 2) / FILES.length;
    const inRow = (from: number, draw: (x: number, y: number, size: number) => string) =>
        SIZES.map((size, nth) => {
            const before = SIZES.slice(0, nth).reduce((sum, one) => sum + one + 18, 0);
            return draw(from + before, 278 + (52 - size) / 2, size);
        }).join("");
    return [
        box(0, 0, SHEET.wide, SHEET.high, 0, filled(files.ground)),
        label("Folders", 18, files),
        ...folders.map((more, nth) => folderAt(frame, files, LEFT + nth * step, 32, 96, `folder${more}`)),
        label("Files", 148, files),
        ...FILES.map((kind, nth) => pageAt(frame, files, LEFT + nth * step, 164, 72, kind)),
        label("As small as in the sidebar, in a list and in heads", 258, files),
        inRow(LEFT, (x, y, size) => folderAt(frame, files, x, y, size)),
        inRow(LEFT + 300, (x, y, size) => pageAt(frame, files, x, y, size, "image")),
        inRow(LEFT + 600, (x, y, size) => pageAt(frame, files, x, y, size, "code")),
        box(0, 342, SHEET.wide, SHEET.high - 342, 0, painted(look, rail.fill)),
        label("Places in the sidebar, large and as they are", 358, rail),
        ...PLACES.map((place, nth) => {
            const x = LEFT + nth * 100;
            return placeAt(frame, rail, x, 372, 40, place) + placeAt(frame, rail, x + 48, 384, 16, place);
        }),
    ].join("");
}
