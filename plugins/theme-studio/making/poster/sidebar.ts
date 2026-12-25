// The sidebar of the window on a poster: places, disks and tags, the tabs where the theme has them there, and Settings at
// its foot.

import { type Place, place } from "./icons.ts";
import {
    box,
    card,
    cornered,
    disc,
    filled,
    inkOf,
    lined,
    type Look,
    lookOfTabs,
    n,
    painted,
    path,
    type Room,
    roundOf,
} from "./look.ts";
import { bar, GAP, marked, markInk, tabBeside, tabIn, windowRound } from "./parts.ts";
import { sign } from "./signs.ts";
import { clearIn, stickersOn } from "./stickers.ts";

/** The places in the sidebar, each with how long its name is. */
const PLACES: readonly (readonly [place: Place, long: number])[] = [
    [["recent", "purple", "clock"], 38],
    [["gallery", "pink", "image"], 42],
    [["home", "orange", "home"], 34],
    [["desktop", "blue", "screen"], 46],
    [["documents", "blue", "text"], 52],
    [["downloads", "green", "down"], 50],
    [["pictures", "red", "image"], 42],
    [["music", "orange", "note"], 32],
];

/** What one part of the sidebar draws in a room, on this ground. */
type Part = (look: Look, room: Room, ground: string) => string;

/** The sidebar in its room. What there is no room for before `foot` is left out. */
export function sidebarOf(look: Look, room: Room, foot: number): string {
    const { seen, style } = look;
    const isApart = style.sheet === "islands";
    const isOwn = seen.sidebar !== seen.window;
    const ground = isApart && !isOwn ? seen.sheet : seen.sidebar;
    const paint = painted(look, ground);
    const before = room.x === 0 ? GAP : 0;
    const island = { ...room, x: room.x + before, wide: room.wide - before - GAP, high: room.high - GAP };
    const inner = isApart ? island : room;
    // A color of its own goes up to the top of the window, or to the rows that are under tabs in the title bar.
    const from = style.tabs === "title" ? room.y : 0;
    const round = from === 0 && before ? windowRound(look) : 0;
    const up = path(cornered({ ...room, y: from, high: room.y + room.high - from }, [round, 0, 0, 0]), paint);
    const under = isApart ? card(look, inner, roundOf(look, "Sheet", 10, 20), paint) : isOwn ? up : "";
    const parts: readonly (readonly [part: Part, high: number, least: number])[] = [
        ...(style.tabs === "sidebar" ? [[tabsIn, 74, 74] as const] : []),
        [placesIn, 152, 46],
        [disksIn, 96, 86],
        [tagsIn, 34, 34],
    ];
    const clear = clearIn(look, inner);
    const end = clear.foot ? Math.min(foot, inner.y + inner.high - clear.foot) : foot;
    let y = room.y + 12 + clear.top;
    const drawn = parts.map(([part, high, least]) => {
        const left = { ...inner, y, high: Math.min(high, end - y) };
        y += high;
        return left.high < least ? "" : part(look, left, ground);
    });
    // Where something is over the foot of the window, Settings are under it.
    const isSeen = foot >= room.y + room.high - GAP;
    const last = { ...inner, y: end - 30, high: 30 };
    const settings = isSeen && last.y >= y ? settingsIn(look, last, ground) : "";
    return under + stickersOn(look, "sidebar", inner, ground) + drawn.join("") + settings;
}

/** The tabs, one under the other, and a line under them. */
const tabsIn: Part = (look, { x, y, wide }, ground) => {
    const tab = { x: x + 8, y, wide: wide - 16, high: 30 };
    return (
        marked(lookOfTabs(look), tab, ground, roundOf(look, "Tabs", 6)) +
        tabIn(look, tab.x, y + 15, tab.wide, markInk(lookOfTabs(look), ground)) +
        tabBeside(look, tab.x, y + 47, ground) +
        path(`M${n(x + 10)} ${n(y + 67)}H${n(x + wide - 10)}`, lined(inkOf(look, ground), 1, 0.14))
    );
};

/** As many of the places as there is room for, in two columns under a word. */
const placesIn: Part = (look, { x, y, wide, high }, ground) => {
    const ink = inkOf(look, ground);
    const all = PLACES.slice(0, Math.floor((high - 17) / 29) * 2).map(([one, long], nth) => {
        const start = x + 16 + (nth % 2) * ((wide - 14) / 2);
        const middle = y + 37 + Math.floor(nth / 2) * 29;
        return place(look, start, middle - 8.5, 17, one, ground) + bar(start + 24, middle, long, ink, 0.6);
    });
    return bar(x + 16, y + 10, 56, ink, 0.4) + all.join("");
};

/** Two disks under a word, and how full each is. */
const disksIn: Part = (look, { x, y, wide }, ground) => {
    const ink = inkOf(look, ground);
    const all = [filled(look.seen.red), filled(ink, 0.5)].map((paint, nth) => {
        const [top, long] = [y + 26 + nth * 35, wide - 56];
        return (
            sign("screen", x + 24, top + 7, 15, ink, 0.7) +
            bar(x + 40, top + 6, 70, ink, 0.6) +
            box(x + 40, top + 16, long, 4, 2, filled(ink, 0.15)) +
            box(x + 40, top + 16, long * [0.86, 0.48][nth], 4, 2, paint)
        );
    });
    return bar(x + 16, y + 10, 42, ink, 0.4) + all.join("");
};

/** Settings, in the color of the window's buttons. */
const settingsIn: Part = (look, { x, y }, ground) => {
    const one = place(look, x + 16, y + 6.5, 17, ["settings", "accent", "gear"], ground);
    return one + bar(x + 40, y + 15, 38, inkOf(look, ground), 0.45);
};

/** Two tags. */
const tagsIn: Part = (look, { x, y }, ground) => {
    const { green, purple } = look.seen;
    const ink = inkOf(look, ground);
    const all = [green, purple].map((color, nth) => {
        const start = x + 16 + nth * 62;
        return (
            box(start, y + 10, 55, 23, 11.5, lined(ink, 1, 0.28)) +
            disc(start + 13, y + 21.5, 4, filled(color)) +
            bar(start + 23, y + 21.5, 21, ink, 0.5)
        );
    });
    return all.join("");
};
