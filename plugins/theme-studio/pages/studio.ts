// The studio itself: its tabs, the buttons below them, and what takes the place of a tab for a while.

import { type Content, looks, type Page, type Sign, type Stay, store, ui } from "glint";
import { say } from "../words.ts";
import { sessionOf } from "./agent/session.ts";
import { background } from "./background.ts";
import { bars } from "./bars.ts";
import { colors } from "./colors.ts";
import { effects } from "./effects.ts";
import { files } from "./files.ts";
import { find } from "./find.ts";
import { finish } from "./finish.ts";
import { garden } from "./garden.ts";
import { takesThemes } from "./of-paste.ts";
import { takesPictures } from "./of-picture.ts";
import { pointed } from "./pointed.ts";
import { shapes } from "./shapes.ts";
import { Shelf } from "./shelf.ts";
import { start } from "./start.ts";
import { steps } from "./steps.ts";
import { stickers } from "./stickers.ts";
import { Work } from "./work.ts";

/** One side of the studio: what a tab shows, or what is shown in the place of one. */
export interface Side {
    /** Gets ready what it shows: when it is opened, and when the look has changed without it. */
    opens?(): Promise<void>;
    /** What stands on it now. */
    blocks(): Content;
    /** Shows what is called so there, after somebody has found it by a word: an effect goes on the look then. */
    shows?(id: string): Promise<void>;
}

/** One that has something to get ready. */
export interface Ready extends Side {
    opens(): Promise<void>;
}

/** What each side has of the studio. */
export interface Studio {
    readonly work: Work;
    readonly given: Stay;
    /** All tabs, as they are called. */
    readonly tabs: readonly { readonly value: Tab; readonly icon: Sign; readonly label: string }[];
    /** Opens a tab. With an `id` it shows what is called so there, see {@link Side.shows}. */
    go(tab: Tab, id?: string): Promise<void>;
    /** Shows `side` in the place of the tab, or of the side that is there already, until the person goes back. */
    over(title: string, side: Side): Promise<void>;
    /** Goes back to what was shown before that. */
    back(): Promise<void>;
    /** Has what is shown get ready anew, after an agent has changed the look. */
    renew(): Promise<void>;
}

/** What takes the place of a tab, with its title. */
export interface Over {
    readonly title: string;
    readonly side: Side;
}

/** The tabs, in their order. */
const TABS = {
    start: { icon: "sparkles", label: () => say("Begin"), side: start },
    colors: { icon: "palette", label: () => say("Colors"), side: colors },
    effects: { icon: "wand-sparkles", label: () => say("Effects"), side: effects },
    background: { icon: "mountain-snow", label: () => say("Background"), side: background },
    shapes: { icon: "shapes", label: () => say("Shapes and text"), side: shapes },
    files: { icon: "folder-open", label: () => say("Files"), side: files },
    bars: { icon: "panel-top", label: () => say("Header and bars"), side: bars },
    stickers: { icon: "sticker", label: () => say("Stickers"), side: stickers },
    garden: { icon: "sprout", label: () => say("Garden"), side: garden },
    finish: { icon: "badge-check", label: () => say("Save and share"), side: finish },
} as const satisfies Record<string, { icon: Sign; label(): string; side(studio: Studio): Side }>;

export type Tab = keyof typeof TABS;

const isTab = (value: unknown): value is Tab => Object.hasOwn(TABS, String(value));

/** The key under which the open tab is kept. */
const OPEN = "tab";

/**
 * The page of the studio. It opens `first`, or the tab that was open the last time. What `covers` makes is shown in the
 * place of that tab at first.
 */
export async function studio(
    given: Stay,
    first?: Tab,
    covers?: (studio: Studio) => Promise<Over>,
): Promise<() => Page> {
    const shelf = new Shelf();
    given.signal.addEventListener("abort", () => shelf.write());
    const [work, last] = await Promise.all([Work.begin(shelf, given.notify), first ?? store.get(OPEN)]);
    const made = new Map<Tab, Side>();
    let tab: Tab = isTab(last) ? last : "start";
    /** What is in the place of the tab. The last of them is seen. */
    const overs: Over[] = [];
    let { turns } = work;

    const tabs = Object.entries(TABS).map(([value, { icon, label }]) => ({
        value: value as Tab,
        icon,
        label: label(),
    }));

    const about: Studio = {
        work,
        given,
        tabs,
        async go(to, id) {
            tab = to;
            overs.length = 0;
            await opened();
            if (id) await shown().shows?.(id);
            await store.set(OPEN, tab);
        },
        async over(title, side) {
            overs.push({ title, side });
            await opened();
        },
        async back() {
            overs.pop();
            await opened();
        },
        renew: opened,
    };

    function shown(): Side {
        const over = overs.at(-1);
        if (over) return over.side;
        const side = made.get(tab) ?? TABS[tab].side(about);
        made.set(tab, side);
        return side;
    }

    async function opened(): Promise<void> {
        turns = work.turns;
        await shown().opens?.();
    }

    /** `does` what changes the look for the side that is shown, which gets ready anew then. */
    const and = (does: () => Promise<unknown>) => async (): Promise<void> => {
        await does();
        if (turns !== work.turns) await opened();
    };

    async function point(): Promise<void> {
        const part = await looks.point();
        if (part) await about.over(part.label, pointed(about, part.options));
    }

    const buttons = (over: boolean): Content => [
        over && ui.button(say("Back"), about.back, { icon: "arrow-left", keys: "Escape" }),
        ui.button(
            say("Undo"),
            and(() => work.goBack()),
            { icon: "undo-2", small: true, keys: "Ctrl+Z", off: !work.canGoBack },
        ),
        ui.button(
            say("Redo"),
            and(() => work.goOn()),
            { icon: "redo-2", small: true, keys: "Ctrl+Y", off: !work.canGoOn },
        ),
        !over &&
            ui.button(say("All steps"), () => about.over(say("All steps"), steps(about)), {
                icon: "clock-arrow-left",
                small: true,
            }),
        ui.button(
            work.isDark ? say("See it in the light") : say("See it in the dark"),
            and(() => work.turn(!work.isDark)),
            { icon: work.isDark ? "sun" : "moon", small: true },
        ),
        !over && ui.button(say("Point at a part"), point, { icon: "mouse-pointer-click", small: true }),
        !over &&
            ui.button(say("Find anything"), () => about.over(say("Find anything"), find(about)), {
                icon: "search",
                small: true,
                keys: "Ctrl+F",
            }),
        !over && tab !== "finish" && ui.button(say("Save…"), () => about.go("finish"), { icon: "save" }),
    ];

    // Agents that the person has connected find the look, whichever tab is open. What fails is said on their page.
    sessionOf(about)
        .offer()
        .catch(() => {});
    const cover = await covers?.(about);
    if (cover) overs.push(cover);
    await opened();
    return () => {
        const over = overs.at(-1);
        return ui.page(
            over?.title ?? say("Theme Studio"),
            !over && ui.tabs(tab, tabs, (value) => about.go(value)),
            looks.changed(and(() => work.catchUp())),
            shown().blocks(),
            // A tab that takes files itself comes first.
            !over && [takesPictures(about), takesThemes(about)],
            buttons(over !== undefined),
        );
    };
}
