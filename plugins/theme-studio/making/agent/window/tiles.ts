// The files in a window as large tiles: plain, each on a card or a print, or standing on shelves.

import { drawingFor } from "../../poster/drawings.ts";
import { box, clipped, cornered, filled, n, type Room, roundOf, shaded } from "../../poster/look.ts";
import { type File, FILES, inkFor, SELECTED, toneFor } from "./files.ts";
import type { Frame } from "./frame.ts";
import { cardFill } from "./glass.ts";
import { writeAt } from "./layout.ts";
import { folderAt, pageAt } from "./pictures.ts";
import { lain, lineRound, markedAt } from "./shapes.ts";
import { BLACK, toward, WHITE } from "./tones.ts";

/** How many stand side by side, how far a picture is under the top of its tile, and how much there is under it. */
const [ACROSS, OVER, UNDER] = [6, 11, 57];
/** How much of its square a folder fills, and a file, and how far they are over their name at the most. */
const [FOLDER, PAGE, LINE] = [0.92, 0.84, 16];

/** The files in rows across a room. */
export function tilesIn(frame: Frame, { x, y, wide, high }: Room): string {
    const step = (wide - 16) / ACROSS;
    const square = step - 24;
    const tall = Math.round(square) + OVER + UNDER;
    const rows = Math.ceil(high / tall);
    const isShelf = frame.look.style.tiles === "shelf";
    const boards = Array.from({ length: isShelf ? rows : 0 }, (_, row) =>
        shelfIn(frame, { x, y: y + row * tall + OVER + square - 2, wide, high: 0 }),
    );
    const tiles = FILES.slice(0, rows * ACROSS).map((one, nth) => {
        const at = { x: x + 8 + (nth % ACROSS) * step, y: y + Math.floor(nth / ACROSS) * tall };
        return tileIn(frame, one, nth, { x: at.x + 2, y: at.y + 2, wide: step - 4, high: tall - 4 }, square);
    });
    const room = cornered({ x, y, wide, high: Math.max(0, high) }, [0, 0, 0, 0]);
    return clipped(frame.look, "rows", room, boards.join("") + tiles.join(""));
}

/** The board that a row stands on, with the shade under it: a real one in the color of cards, or else a line. */
function shelfIn({ look, tones }: Frame, { x, y, wide }: Room): string {
    const { ground, text, isDark } = tones.files;
    const own = tones.card === tones.files ? undefined : tones.card.card;
    const thick = own ? 7 : 3;
    const shade = shaded(look, [
        [0, BLACK, isDark ? 0.34 : 0.1],
        [1, BLACK, 0],
    ]);
    return (
        box(x, y, wide, thick, 0, filled(own ?? toward(ground, text, isDark ? 0.3 : 0.24))) +
        (own ? box(x, y, wide, 1, 0, filled(toward(own, WHITE, 0.28))) : "") +
        box(x, y + thick, wide, 5, 0, shade)
    );
}

function tileIn(frame: Frame, one: File, nth: number, room: Room, square: number): string {
    const { look, tones } = frame;
    const { tiles } = look.style;
    const { kind, name, size = "" } = one;
    const isSelected = nth === SELECTED;
    const isCard = tiles === "card" || tiles === "polaroid";
    const on = isCard ? tones.card : tones.files;
    const tone = toneFor(frame, isCard, isSelected);
    // A print has the corners of paper, and lies on the sheet.
    const round = tiles === "polaroid" ? 2 : roundOf(look, "Rows", 8);
    const { x, y, wide } = room;
    const middle = x + wide / 2;
    const paint = cardFill(look, on.card);
    return [
        isCard ? (tiles === "polaroid" ? lain(look, room, round, paint) : card(room, round, paint)) : "",
        isCard && !isSelected ? lineRound(room, round, on.line) : "",
        isSelected ? markedAt(look, room, on, tones.mark, on.selected, round) : "",
        pictureOf(frame, one, middle, y + OVER - 2, square),
        writeAt(look, name, middle, y + square + 24, {
            size: 12,
            color: inkFor(frame, kind, tone),
            at: "middle",
            room: wide - 12,
        }),
        writeAt(look, size, middle, y + square + 41, { size: 11, color: tone.quiet, at: "middle" }),
    ].join("");
}

const card = ({ x, y, wide, high }: Room, round: number, paint: string): string => box(x, y, wide, high, round, paint);

/** What is on a tile in its square: a photo as wide as that, or the picture of a file or a folder. */
function pictureOf(frame: Frame, { kind }: File, middle: number, y: number, square: number): string {
    const isStanding = frame.look.style.tiles === "shelf";
    if (kind === "image") return photo(middle - square / 2, y + (isStanding ? 0.25 : 0.125) * square, square);
    const isFolder = kind === "folder";
    const across = square * (isFolder ? FOLDER : PAGE);
    // The air that there is under it in its own picture, and in its square: what stands on a board is without that, and
    // others are no further over their name than a line.
    const foot = isFolder && !drawingFor(frame.look, "folder") ? 0.15 : 0.06;
    const air = (square - across) / 2 + across * foot;
    const lower = isStanding ? air : Math.max(0, air - LINE);
    const at = [middle - across / 2, y + (square - across) / 2 + lower] as const;
    const tone = frame.tones.files;
    return isFolder ? folderAt(frame, tone, ...at, across) : pageAt(frame, tone, ...at, across, kind);
}

/** A photo, as nobody's own are in the picture: a bay in the morning. */
const photo = (x: number, y: number, wide: number): string =>
    `<svg x="${n(x)}" y="${n(y)}" width="${n(wide)}" height="${n(wide * 0.75)}" viewBox="0 0 120 90">` +
    `<path d="M0 0H120V90H0z" fill="#f3c08b"/><path d="M0 0H120V26H0z" fill="#f7d9a8"/><circle cx="82" cy="40" ` +
    `r="11" fill="#fff4d6"/><path d="M0 46L22 32L44 46L64 36L92 48L120 38V60H0z" fill="#b5708a"/>` +
    `<path d="M0 54H120V90H0z" fill="#4d6d9a"/><path d="M62 60H102M70 67H96M58 74H106" stroke="#fbe3b4" ` +
    `stroke-width="2" stroke-opacity=".7"/></svg>`;
