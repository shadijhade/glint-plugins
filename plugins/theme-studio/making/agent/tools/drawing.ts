// The tool with which an agent draws: it looks at the drawing as Glint does, puts it into the theme with what shows it,
// and gives pictures of it.

import { dressed } from "../../drawn/index.ts";
import { styleOf, type Theme, withStyle } from "../../theme.ts";
import type { Bench, Sight } from "../bench.ts";
import { NAMED, UNDRAWN, withDrawing } from "../changes.ts";
import type { Answer, Tool } from "../desk.ts";
import { checked, isFixed, MOST_IN_ALL, sizeOf } from "../drawing.ts";
import { GROUNDS, isName, type Named, NAMES, namedBy } from "../names.ts";
import { listed, together } from "../said.ts";
import { LAYERS, MOST_STICKERS, MOVES, NUMBERS, SPOTS, stickerIn } from "../stickers.ts";
import { nearest, OWN } from "../values.ts";
import type { View } from "../window/index.ts";
import { tooMany } from "./changing.ts";
import { flag, number, oneOf, STEP, takes, text } from "./schema.ts";

/** What a drawing with a name of its own can be for. */
const FOR = ["sticker", "emblem", "folder_sign", "later"] as const;

interface Drawn {
    readonly name: string;
    readonly svg: string;
    readonly step: string;
    readonly for?: (typeof FOR)[number];
    readonly place?: Record<string, unknown>;
}

const numeric = (key: string, description: string) => {
    const [least, most, usual] = NUMBERS[key];
    return number(`${description} Without it, ${usual}.`, least, most);
};

const PLACE = takes({
    at: oneOf("The corner, side or middle that it keeps to when the window gets another size.", SPOTS),
    on: oneOf(
        'How far to the front: "window" is behind everything, "files" on the sheet under the files (without it), ' +
            '"head" on the header behind its words, "breakout" on it too and, where it is higher than that, out over its ' +
            'top, "sidebar" on the sidebar behind its words, "top" over everything.',
        LAYERS,
    ),
    x: numeric("x", "Pixels from there into the window. Less than 0 is over the edge."),
    y: numeric("y", "Pixels from there into the window."),
    size: numeric("size", "Pixels that it is high."),
    turn: numeric("turn", "Degrees round the clock."),
    flip: flag("Whether it looks the other way."),
    color: text('What the drawing calls @color: "#rrggbb" or a name such as "accent" (without it), "second", "quiet".'),
    strength: numeric("strength", "How plain it is."),
    moves: oneOf(
        'How it moves, slowly: "still" (without it), "floats" up and down, "drifts" to one side and back, "glows": it ' +
            'turns pale and comes back, "passes" all the way across and in again at the other side.',
        MOVES,
    ),
    mirrors: flag("false for what has letters in it, so that it isn't turned round where one reads from the right."),
    room: numeric("room", "How wide the part of the window that it is on has to be for it to be there at all."),
    keepsClear: flag("On the sidebar, at its top or its foot: true, and nothing is written over it."),
});
PLACE.description = "Where a sticker is. Without it, a new one is 120 high in the lower right corner.";

export const drawing = (bench: Bench): Tool => ({
    name: "draw",
    about:
        "Puts one drawing of yours into the theme and shows it: an SVG that you write. Its name says what it is " +
        'for. "scene" is behind the whole window (viewBox 0 0 1600 1000), "head" behind the header (0 0 2000 100, ' +
        'what counts in its right half), "pattern" a tile that repeats without a seam. "folder", "file" and "place" ' +
        '(0 0 48 48) take the place of all icons of that kind, and "folder-music", "file-image", "place-home" and ' +
        'so on of one kind alone. Any other name, such as "moon", is a sticker or a sign. "-light" or "-dark" behind ' +
        "any name is for that side alone. The options that show it are set for you, and the same " +
        'name again takes its place. Read `read_guide` "drawing" before your first one, and "icons" before folders ' +
        "and files. Only shapes are taken: no text, image, filter, pattern element or style sheet. Colors are " +
        "#rrggbb or, better, @ and the name of one of the theme's (@accent, @accent-40, @window, @folder …), so " +
        "that it goes with both sides. The answer has pictures: the drawing alone on both sides, and the window " +
        "with it. For many small ones at once, give them to `change_theme` as `drawings` and look at them with " +
        '`see` "icons".',
    takes: takes(
        {
            name: text('What it is for, or a name of its own: small letters, digits and "-".'),
            svg: text(
                "The whole drawing, from <svg viewBox='…'> to </svg>, up to 64 KB. Write its attributes with ' and " +
                    'not ".',
            ),
            step: STEP,
            for: oneOf(
                'Only for a name of its own: "sticker" (without it), "emblem" for the small sign in the title bar, ' +
                    '"folder_sign" for the sign on every folder, "later" to use it yourself in `change_theme`.',
                FOR,
            ),
            place: PLACE,
        },
        "name",
        "svg",
        "step",
    ),
    async does({ name, svg: written, step, for: use, place }: Drawn): Promise<Answer> {
        const { svg, wrong, notes } = checked(written);
        const why = [...wrongIn(name), ...wrong];
        if (why.length > 0)
            return { text: listed(`“${name}” isn't drawn, and the theme is as it was. Mend this:`, why) };
        const { [name]: read } = await bench.drawn({ [name]: svg });
        if (!read) return { text: `“${name}” isn't drawn, and the theme is as it was: ${UNDRAWN}.` };
        const { theme } = bench.desk.work;
        const named = namedBy(name);
        const put = named.use === "sticker" ? stuck(theme, name, named.base, read, use, place) : undefined;
        const into = put?.into ?? ((theme: Theme) => shownAs(theme, name, named, read));
        const many = tooMany(into(theme)) || put?.refused;
        if (many) return { text: many };
        const isOther = await bench.change(step, into);
        const side = named.side ?? bench.side;
        const isHead = named.use === "head";
        const sights: Sight[] = [
            ...(use === "later" && put ? [] : [{ side, view: viewOf(named) }]),
            ...(isHead ? [{ side, view: "narrow" } as const] : []),
        ];
        const text = together(
            isOther ? `“${name}” is ${put?.is ?? "in the theme and seen"}.` : "That drawing was there already.",
            listed("Good to know:", [...notes, ...hints(bench.desk.work.theme, name, named, read)]),
            `The first picture is the drawing alone, on the ${named.side ?? "light and on the dark"} side` +
                (sights.length > 0 ? ", and the next one the window with it." : ".") +
                (isHead ? ` ${NARROW}` : ""),
        );
        return await bench.shows(text, [{ drawing: name }, ...sights]);
    },
});

/** What to look for in the last picture of a header. */
const NARROW =
    "The last one is the header with a preview beside the files, where it is only 480 pixels wide and the words stand " +
    "right beside what counts. Can they still be read at once, with no line or bright spot running through them?";

/** What is wrong with a name. */
function wrongIn(name: string): string[] {
    if (!isName(name)) return [NAMED];
    const { base } = namedBy(name);
    const [first] = base.split("-");
    const isUse = [...GROUNDS, "folder", "file", "place"].includes(first);
    if (!isUse || NAMES.includes(base)) return [];
    const of = NAMES.filter((one) => one.startsWith(first));
    return [`there is no kind "${base}", the nearest is "${nearest(base, of) ?? first}". There are ${of.join(", ")}`];
}

/** `theme` with a drawing that has a use by its name, and with what shows it. */
function shownAs(theme: Theme, name: string, { use, side }: Named, svg: string): Theme {
    const ground = GROUNDS.find((one) => one === use);
    return ground ? dressed(theme, ground, svg, side) : withDrawing(theme, name, svg);
}

/** What becomes of a drawing with a name of its own: where it is, or why it can't be there. */
interface Stuck {
    into(theme: Theme): Theme;
    readonly is: string;
    readonly refused?: string;
}

function stuck(
    theme: Theme,
    name: string,
    base: string,
    svg: string,
    use?: Drawn["for"],
    place?: Drawn["place"],
): Stuck {
    const draw = OWN + base;
    const { stickers = [], emblem, folderSign, head } = styleOf(theme);
    const drawn = (theme: Theme) => withDrawing(theme, name, svg);
    const isShown = [emblem, folderSign, ...stickers.map(({ draw }: { draw: string }) => draw)].includes(draw);
    if (use === "emblem") return { into: (theme) => withStyle(drawn(theme), { emblem: draw }), is: "in the title bar" };
    if (use === "folder_sign") {
        return { into: (theme) => withStyle(drawn(theme), { folderSign: draw }), is: "on every folder" };
    }
    if (use === "later" || (isShown && !use && !place)) {
        return { into: drawn, is: isShown ? "changed, where it was before" : `there, to be used as "${draw}"` };
    }
    const { sticker, refused } = stickerIn({ ...place, draw }, [base]);
    const at = stickers.findIndex((one: { draw: string }) => one.draw === draw);
    const all = at < 0 ? [...stickers, sticker] : stickers.with(at, { ...stickers[at], ...sticker });
    const isFull =
        all.length > MOST_STICKERS && `There can be ${MOST_STICKERS} stickers, and there are so many already.`;
    const isHidden = ["head", "breakout"].includes(String(sticker?.on)) && ["small", "hidden"].includes(head);
    const hides = isHidden && 'The header is a line, and has no room for it: set `head` to "regular" or larger first.';
    return {
        into: (theme) => withStyle(drawn(theme), { stickers: all }),
        is: `a sticker on the window, ${sticker?.size ?? NUMBERS.size[2]} high`,
        refused: listed("The place isn't one:", refused) || isFull || hides || undefined,
    };
}

/** What to look at: large folders and files are seen as tiles, and all else in a window as it is mostly. */
const viewOf = ({ use }: Named): View => (use === "folder" || use === "file" ? "tiles" : "window");

/** How many times as wide as high a drawing is to be, from which to which, and how to write that. */
const SHAPES: Readonly<Record<string, readonly [least: number, most: number, box: string]>> = {
    scene: [1.3, 2, "0 0 1600 1000"],
    head: [14, 30, "0 0 2000 100"],
    folder: [0.9, 1.1, "0 0 48 48"],
    file: [0.9, 1.1, "0 0 48 48"],
    place: [0.9, 1.1, "0 0 48 48"],
};

function hints(theme: Theme, name: string, { use, side }: Named, svg: string): string[] {
    const [wide, high] = sizeOf(svg);
    const [least, most, box] = SHAPES[use] ?? [0, Infinity, ""];
    const all = Object.values<string>(styleOf(theme).drawings ?? {});
    const bytes = new TextEncoder().encode(all.join("")).length;
    const isOwn = use !== "sticker" && !side && isFixed(svg);
    return [
        (wide / high < least || wide / high > most) &&
            `it is ${wide} by ${high}, and a ${use} is best with viewBox '${box}': else much of it is cut off or empty`,
        isOwn &&
            "all its colors are its own, so it looks the same in the light and in the dark. Name colors of the theme " +
                `in it, such as @accent or @window, or draw "${name}-dark" too`,
        bytes > MOST_IN_ALL &&
            `all drawings are ${Math.round(bytes / 1024)} KB together, and a theme can't have more than 512 KB: simplify ` +
                "the largest",
    ].filter((one) => typeof one === "string");
}
