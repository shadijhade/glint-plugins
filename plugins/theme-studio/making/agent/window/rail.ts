// The sidebar of a window: the open tabs, the places, two disks, a few tags, and Settings at its foot.

import { box, disc, filled, lookOfTabs, painted, type Room, roundOf } from "../../poster/look.ts";
import { type Frame } from "./frame.ts";
import { glassIn, isGlass } from "./glass.ts";
import { GAP, rowOf, sheetRound, weightsOf, wideIn, writeAt } from "./layout.ts";
import { folderAt, placeAt, signAt } from "./pictures.ts";
import { fourOf, lain, lineAt, lineRound, markedAt } from "./shapes.ts";
import { cardIn } from "./sheet.ts";
import { clearIn, stuckIn } from "./stickers.ts";
import { readOn, seenIn, type Tone } from "./tones.ts";

const PLACES = [
    ["recent", "Recent"],
    ["gallery", "Gallery"],
    ["home", "Home"],
    ["desktop", "Desktop"],
    ["documents", "Documents"],
    ["downloads", "Downloads"],
    ["pictures", "Pictures"],
    ["music", "Music"],
    ["videos", "Videos"],
] as const;

/** Two disks, and how full each is. */
const DISKS = [
    ["Local Disk (C:)", 0.92],
    ["Drive (D:)", 0.57],
] as const;

const TAGS = [
    ["city", 5, "#84cc16"],
    ["launch", 4, "#6366f1"],
    ["film", 2, "#f59e0b"],
] as const;

/** The sidebar in its room, with what it lies on. `air` is what a sheet has over its fill. */
export function railIn(frame: Frame, room: Room, air: (tone: Tone, room: Room) => string): string {
    const { look, tones, high } = frame;
    const { style } = look;
    const isCard = style.sheet === "islands";
    const isLeft = room.x === 0;
    const { rail: tone, window } = tones;
    const inner = isCard
        ? { x: room.x + (isLeft ? GAP : GAP / 2), y: room.y, wide: room.wide - GAP * 1.5, high: room.high - GAP }
        : room;
    const round = sheetRound(look);
    // With no color of its own an island is a sheet as the files' is. Any other sidebar has its color up to the top, or to
    // the rows that are under tabs in the title bar.
    const isOwn = tone !== window;
    const from = style.tabs === "title" ? room.y : 0;
    const card = () =>
        isOwn
            ? lain(look, inner, round, painted(look, tone.fill))
            : cardIn(frame, "rail", inner, fourOf(round), tone.sheet) + air(tone, inner);
    const ground = isCard
        ? isGlass(look, "panel")
            ? glassIn(frame, "panel", inner, fourOf(round), isOwn ? tone.round : seenIn(tone, tone.sheet))
            : card() + lineRound(inner, round, tone.line)
        : isOwn
          ? box(room.x, from, room.wide, high - from, 0, painted(look, tone.fill))
          : "";
    return ground + stuckIn(frame, "sidebar", inner, tone) + insideOf(frame, inner, tone, isCard);
}

function insideOf(frame: Frame, room: Room, tone: Tone, isCard: boolean): string {
    const clear = clearIn(frame, room);
    const [x, wide, top] = [room.x, room.wide, room.y + clear.top];
    const { look, tones } = frame;
    const { style, seen } = look;
    const [right, foot] = [x + wide, room.y + room.high - (clear.foot || (isCard ? 0 : GAP))];
    const [, medium, strong] = weightsOf(look);
    const row = rowOf(look, 34);
    const drawn: string[] = [];
    const label = (text: string, at: number) =>
        drawn.push(writeAt(look, text, x + 16, at, { size: 12, color: tone.quiet, weight: strong }));
    let y = top + (isCard ? 6 : 0);

    if (style.tabs === "sidebar") {
        label("Open tabs", y + 14);
        y += 28;
        const tab = rowOf(look, 28);
        const own = lookOfTabs(look);
        const on = own.style.marks === "solid" ? tones.mark : tone;
        const middle = y + tab / 2;
        drawn.push(
            markedAt(
                own,
                { x: x + 8, y, wide: wide - 16, high: tab },
                tone,
                tones.mark,
                tone.open,
                roundOf(look, "Tabs", 6),
            ),
            folderAt(frame, on, x + 18, middle - 8, 16),
            writeAt(look, "Studio", x + 42, middle, { color: on.text, weight: medium }),
            signAt(frame, "x", right - 21, middle, on.quiet, 12),
        );
        y += tab + 2;
        drawn.push(
            placeAt(frame, tone, x + 18, y + tab / 2 - 8, 16, "downloads"),
            writeAt(look, "Downloads", x + 42, y + tab / 2, { color: tone.quiet }),
        );
        y += tab + 9;
        drawn.push(lineAt(x + 8, y, wide - 16, 1, tone.border));
        y += 9;
    } else if (!isCard) y += 6;

    label("Quick access", y + 12);
    y += 25;
    PLACES.forEach(([place, name], nth) => {
        const start = nth % 2 ? x + wide / 2 + 8 : x + 14;
        const middle = y + Math.floor(nth / 2) * row + row / 2;
        drawn.push(
            placeAt(frame, tone, start, middle - 8, 16, place),
            writeAt(look, name, start + 23, middle, { color: tone.text, room: wide / 2 - 38 }),
        );
    });
    y += Math.ceil(PLACES.length / 2) * row + 8;

    if (y + 22 + rowOf(look, 41) > foot) return drawn.join("");
    label("This PC", y + 9);
    y += 22;
    for (const [name, used] of DISKS) {
        const tall = rowOf(look, 41);
        if (y + tall > foot) return drawn.join("");
        const middle = y + tall / 2 - 4;
        const [from, long, isFull] = [x + 60, wide - 78, used > 0.9];
        drawn.push(
            signAt(frame, "chevron-right", x + 20, middle, tone.quiet, 12, 0.8),
            placeAt(frame, tone, x + 34, middle - 7, 16, "drive", isFull ? readOn(seen.red, tone.ground) : undefined),
            writeAt(look, name, from, middle, { color: tone.text }),
            box(from, middle + 13, long, 4, 2, filled(tone.text, 0.12)),
            box(
                from,
                middle + 13,
                long * used,
                4,
                2,
                filled(isFull ? readOn(seen.red, tone.ground) : tone.quiet, isFull ? 1 : 0.7),
            ),
        );
        y += tall;
    }
    if (y + row < foot) {
        drawn.push(
            placeAt(frame, tone, x + 34, y + row / 2 - 8, 16, "bin"),
            writeAt(look, "Recycle Bin", x + 60, y + row / 2, { color: tone.text }),
        );
        y += row + 10;
    }
    if (y + 46 < foot) {
        label("Tags", y + 8);
        y += 20;
        let at = x + 14;
        for (const [tag, count, color] of TAGS) {
            const across = 24 + wideIn(look, tag, 12) + 18;
            if (at + across > right - 6) break;
            drawn.push(
                lineRound({ x: at, y, wide: across, high: 24 }, 12, tone.line),
                disc(at + 12, y + 12, 4, filled(color)),
                writeAt(look, tag, at + 20, y + 12, { size: 12, color: tone.text }),
                writeAt(look, String(count), at + across - 9, y + 12, { size: 12, color: tone.quiet, at: "right" }),
            );
            at += across + 6;
        }
        y += 24;
    }
    // Settings are at its foot, where the rest leaves room for them.
    const last = (clear.foot ? foot : room.y + room.high) - GAP - row;
    if (y > last) return drawn.join("");
    drawn.push(
        placeAt(frame, tone, x + 18, last + row / 2 - 8, 16, "settings", tone.accent),
        writeAt(look, "Settings", x + 42, last + row / 2, { color: tone.quiet }),
    );
    return drawn.join("");
}
