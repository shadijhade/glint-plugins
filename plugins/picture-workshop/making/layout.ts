// Where everything stands on a contact sheet.

import { scaled, type Size } from "./recipe.ts";

/** What the person has set. */
export interface SheetSettings {
    paper: Paper;
    columns: number;
    rows: number;
    /** How much room is between the pictures, in hundredths of the sheet's shorter side. */
    space: number;
    ground: string;
    hasNames: boolean;
    heading: string;
    format: "jpg" | "png";
}

/** Paper with 300 dots to an inch, and a screen. */
export const PAPERS = {
    a4: { width: 2480, height: 3508 },
    "a4 across": { width: 3508, height: 2480 },
    letter: { width: 2550, height: 3300 },
    "letter across": { width: 3300, height: 2550 },
    screen: { width: 3840, height: 2160 },
};

export type Paper = keyof typeof PAPERS;

export interface Area extends Size {
    x: number;
    y: number;
}

export interface Layout {
    size: Size;
    /** Where the pictures can be, row by row. Below each is room for a name. */
    areas: Area[];
    /** How high the letters of the names and of the heading are. */
    letters: number;
    headLetters: number;
    /** The feet of the names below the pictures, and that of the heading below the top. */
    nameFoot: number;
    headFoot: number;
}

/** Lays out a sheet of this `size`. Its first picture is on the side from which the person reads. */
export function layOut(settings: SheetSettings, size: Size, isRightToLeft: boolean): Layout {
    const { columns, rows, space, hasNames, heading } = settings;
    const shorter = Math.min(size.width, size.height);
    const gap = Math.round((shorter * space) / 100);
    const headLetters = shorter / 40;
    const top = gap + (heading.trim() ? Math.round(headLetters * 1.8) : 0);
    const width = Math.floor((size.width - gap * (columns + 1)) / columns);
    const height = Math.floor((size.height - top - gap * rows) / rows);
    // As large as there is room for, and still to be read.
    const letters = Math.min(Math.max(width * 0.07, shorter / 110), shorter / 45);
    const forName = hasNames ? Math.round(letters * 1.7) : 0;
    const areas = Array.from({ length: columns * rows }, (_, number) => {
        const row = Math.floor(number / columns);
        const column = isRightToLeft ? columns - 1 - (number % columns) : number % columns;
        return {
            x: gap + column * (width + gap),
            y: top + row * (height + gap),
            width,
            height: Math.max(1, height - forName),
        };
    });
    return { size, areas, letters, headLetters, nameFoot: letters * 1.25, headFoot: gap + headLetters };
}

/** The largest place in an `area` for a picture of this `size`, in its middle. */
export function placeIn(area: Area, size: Size): Area {
    const { width, height } = scaled(size, Math.min(area.width / size.width, area.height / size.height));
    return {
        x: area.x + Math.floor((area.width - width) / 2),
        y: area.y + Math.floor((area.height - height) / 2),
        width,
        height,
    };
}
