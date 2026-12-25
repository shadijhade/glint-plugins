// The small signs in a window of Glint, drawn in lines.

import { lined, n } from "./look.ts";

/** The strokes of each sign, on a ground of 24 by 24. */
export const STROKES = {
    again: "M20 11a8 8 0 1 0-.7 4.5M20 4.5V11h-6.5",
    back: "M19 12H5M11 6l-6 6 6 6",
    bin: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5",
    clock: "M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 1 0 0-17zM12 7.5V12l3 2",
    close: "M6 6l12 12M18 6L6 18",
    code: "M9 7l-5 5 5 5M15 7l5 5-5 5",
    copy: "M9 9h11v11H9zM5.5 15H4V4h11v1.5",
    cut:
        "M8 8L20 19M8 16L20 5M6 3.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 1 0 0-5z" +
        "M6 15.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 1 0 0-5z",
    down: "M12 4v11M7 10.5l5 5 5-5M5 20h14",
    film: "M8 5l11 7-11 7z",
    find: "M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 1 0 0-13zM15.5 15.5l5 5",
    forth: "M5 12h14M13 6l6 6-6 6",
    gear:
        "M10.2 5L10.6 2.6h2.8L13.8 5l2 .8 2-1.4 2 2-1.4 2 .8 2 2.4.4v2.4l-2.4.4-.8 2 1.4 2-2 2-2-1.4-2 .8-.4 2.4h-2.8" +
        "L10.2 19l-2-.8-2 1.4-2-2 1.4-2-.8-2-2.4-.4v-2.4l2.4-.4.8-2-1.4-2 2-2 2 1.4zM12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6z",
    grid: "M4 5h16v14H4zM4 11.5h16M10.5 5v14",
    home: "M4 11l8-7 8 7v9H4zM10 20v-6h4v6",
    image: "M3.5 5h17v14h-17zM4 17l5-5 4 4 3-3 4 4M15.5 8.5h.1",
    least: "M6 12h12",
    more: "M9.5 6l6 6-6 6",
    most: "M6 6h12v12H6z",
    name: "M4 20l1.2-4.8L16.5 4 20 7.5 8.8 18.8z",
    new: "M3 6.5h6L11.5 9H21v10H3zM12 11.5v5M9.5 14h5",
    note:
        "M9 17.5V6l10-2v11.5M6.5 15a2.5 2.5 0 1 0 0 5 2.5 2.5 0 1 0 0-5z" +
        "M16.5 13a2.5 2.5 0 1 0 0 5 2.5 2.5 0 1 0 0-5z",
    pack: "M4 5h16v14H4zM12 5v4M12 11v2M10.5 14h3v2.5h-3z",
    paste: "M8 5H5v15h14V5h-3M9 3h6v4H9zM9 14h6",
    screen: "M3 4.5h18V16H3zM8.5 20h7M12 16v4",
    text: "M5 6.5h14M5 12h14M5 17.5h9",
    up: "M12 19V5M6 11l6-6 6 6",
    view:
        "M4 7.5h9M18 7.5h2M4 16.5h2M11 16.5h9M15.5 5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 1 0 0-5z" +
        "M8.5 14a2.5 2.5 0 1 0 0 5 2.5 2.5 0 1 0 0-5z",
} as const;

/** What a sign is called. */
export type Sign = keyof typeof STROKES;

/** A sign with its middle at (x, y). `much` is how plain it is, `wide` how thick its lines are where it is 24 wide. */
export function sign(name: Sign, x: number, y: number, size: number, color: string, much = 1, wide = 1.9): string {
    const at = `translate(${n(x - size / 2)} ${n(y - size / 2)}) scale(${n(size / 24)})`;
    const paint = `${lined(color, wide, much)} stroke-linecap="round" stroke-linejoin="round"`;
    return `<path d="${STROKES[name]}" transform="${at}" ${paint}/>`;
}
