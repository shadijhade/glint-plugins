// The tab "Colors": five colors on a wheel that the whole window follows while they are dragged, the characters that a look
// can have in them, and how its light side and its dark one go together.

import { type Content, type Drawn, looks, pictureOf, ui } from "glint";
import { newSeed } from "../making/chance.ts";
import { faults, mended } from "../making/check.ts";
import { colorOf } from "../making/color.ts";
import { HARMONIES } from "../making/harmony.ts";
import { otherSide, swapped, underFiles, wholeOf } from "../making/modes.ts";
import { KINDS, type Kind, ROLES } from "../making/palette.ts";
import { paletteOf, styleOf, type Theme, withStyle } from "../making/theme.ts";
import { drawnWheel, placeOf } from "../making/wheel.ts";
import { say } from "../words.ts";
import { dragged, type Handles, handlesOf, inKind, painted, relit, ruled, thrown, withOwn } from "./colors/handles.ts";
import type { Side, Studio } from "./studio.ts";

/** How large the wheel is, how many times finer it is drawn, and how light. */
const WHEEL = 260;
const FINER = 2;
const LIGHT = 0.72;

/** How long the hand rests before the small windows are made for where it is. */
const RESTS = 300;

/** The sliders of a wish. */
type Slider = "tint" | "depth" | "blend";

/** What there is to see in small. */
interface Small {
    /** The look in the manner of each kind. */
    readonly kinds: ReadonlyMap<Kind, Drawn>;
    readonly sides: readonly [light: Drawn, dark: Drawn];
}

export function colors({ work, given }: Studio): Side {
    const wheel = pictureOf(drawnWheel(WHEEL * FINER, LIGHT)).resize(WHEEL, WHEEL);
    /** The handles by the colors that the window had here. So "Undo" brings them back too, and other shapes keep them. */
    const known = new Map<string, Handles>();
    let handles = read();
    /** The small windows. They stay as they are while the hand moves. */
    let small = drawnSmall();
    let rests: ReturnType<typeof setTimeout> | undefined;

    /** The colors that the window has now, as one text. */
    function nameOfColors(): string {
        return JSON.stringify([work.isDark, Object.entries(paletteOf(work.theme, work.isDark)).sort()]);
    }

    function read(): Handles {
        return known.get(nameOfColors()) ?? handlesOf(work.theme, work.isDark, work.seen);
    }

    /**
     * The kinds are without the look's own drawings: so their colors can be told apart, and a drag, which has all that is on
     * the page sent to Glint at each step, isn't slowed down by them.
     */
    function drawnSmall(): Small {
        const { theme } = work;
        const bare = withStyle(theme, { drawings: undefined, stickers: undefined });
        const inEach = KINDS.map((kind) => {
            const as = inKind(handles, kind);
            return [kind, looks.picture(painted(bare, as), { isDark: as.wish.isDark })] as const;
        });
        return {
            kinds: new Map(inEach),
            sides: [looks.picture(theme, { isDark: false }), looks.picture(theme, { isDark: true })],
        };
    }

    function rest(): void {
        clearTimeout(rests);
        known.set(nameOfColors(), handles);
        small = drawnSmall();
    }

    /** Has the window look as the handles say that are `next`. What `joins` is a part of what goes on under the hand. */
    async function put(next: Handles, label: string, joins?: string): Promise<void> {
        clearTimeout(rests);
        known.set(nameOfColors(), handles);
        handles = next;
        await work.change(label, (theme) => painted(theme, next), { joins, isDark: next.wish.isDark });
        if (!joins) return rest();
        clearTimeout(rests);
        rests = setTimeout(() => {
            if (given.signal.aborted) return;
            rest();
            given.show();
        }, RESTS);
    }

    /** Has the look be another one that isn't made by the handles, and has those find their places in it. */
    async function become(label: string, make: (theme: Theme) => Theme, isDark = work.isDark): Promise<void> {
        await work.change(label, make, { isDark });
        handles = read();
        rest();
    }

    async function mend(): Promise<void> {
        await work.change(say("Readable"), (theme) => mended(theme, work.isDark, work.seen));
        handles = withOwn(handles, work.theme);
        rest();
    }

    const slider = (label: string, key: Slider) =>
        ui.slider(label, handles.wish[key], {
            id: key,
            unit: "%",
            change: (value) => put({ ...handles, wish: { ...handles.wish, [key]: value } }, label, key),
        });

    const onWheel = (): Content => {
        const { five, held, harmony } = handles;
        return [
            ui.picture(wheel, say("The colors of the look"), {
                handles: five.map((color, at) => ({
                    ...placeOf(color),
                    label: say(ROLES[at].label),
                    color: colorOf(color),
                })),
                move: (which, across, down) => put(dragged(handles, which, across, down), say("Colors"), "wheel"),
            }),
            ui.button(say("Other colors"), () => put(thrown(handles, newSeed()), say("Other colors")), {
                icon: "dices",
            }),
            ui.choice(
                say("Harmony"),
                harmony.id,
                HARMONIES.map(({ id, label }) => ({ value: id, label: say(label) })),
                {
                    hint: say(harmony.detail),
                    change: (id) => {
                        const rule = HARMONIES.find((one) => one.id === id) ?? harmony;
                        if (rule.turns.length === 0) {
                            handles = { ...handles, harmony: rule, from: handles.five };
                            return rest();
                        }
                        return put(ruled(handles, rule), say("Harmony"));
                    },
                },
            ),
            ui.slider(lightOf(held), Math.min(97, Math.max(5, Math.round(five[held].l * 100))), {
                id: "light",
                min: 5,
                max: 97,
                unit: "%",
                change: (value) => put(relit(handles, value / 100), lightOf(held), "light"),
            }),
        ];
    };

    const kinds = (): Content => [
        ui.text(`### ${say("In these colors")}`),
        ui.tiles(KINDS, {
            id: "kinds",
            size: "small",
            pick: "one",
            picked: KINDS.filter((kind) => isOf(handles, kind)),
            title: ({ label }) => say(label),
            picture: (kind) => small.kinds.get(kind),
            change: ([kind]) => kind && put(inKind(handles, kind), say(kind.label)),
        }),
        slider(say("How much color"), "tint"),
        slider(say("How much depth"), "depth"),
        slider(say("Blend of two colors"), "blend"),
    ];

    const reads = (): Content => {
        const [under] = underFiles(work.theme);
        const [first] = faults(work.seen, under);
        if (!first) return ui.note(say("Everything is easy to read"), "good");
        return [
            ui.note(say("Hard to read: {what}", { what: say(first.label) }), "warn"),
            ui.button(say("Make it readable"), mend, { icon: "wand-sparkles" }),
        ];
    };

    const bothSides = (): Content => [
        ui.text(`### ${say("Light and dark")}`),
        ui.compare(...small.sides, say("The look in the light, and in the dark")),
        ui.button(work.isDark ? say("Make the light side from this") : say("Make the dark side from this"), () => {
            const { isDark, seen } = work;
            return become(say("Light and dark"), (theme) => readOn(otherSide(theme, isDark, seen), !isDark), !isDark);
        }),
        ui.button(say("Swap their colors"), () => {
            return become(say("Light and dark"), (theme) => [false, true].reduce(readOn, swapped(theme)));
        }),
    ];

    return {
        async opens() {
            handles = read();
            rest();
        },
        blocks: () => [
            onWheel(),
            kinds(),
            reads(),
            bothSides(),
            looks.section("colors"),
            looks.section("text-colors"),
            looks.section("sign-colors"),
        ],
    };
}

/** `theme` where all of its light or its dark side can be read. */
function readOn(theme: Theme, isDark: boolean): Theme {
    const named = paletteOf(theme, isDark);
    const seen = wholeOf(named, isDark);
    // The words on a toolbar that is filled with the accent are on that.
    if (styleOf(theme).barFill === "accent" && !named.toolbar) seen.toolbar = seen.accent;
    return mended(theme, isDark, seen);
}

/** Whether all of the window is made in the manner of `kind`. */
const isOf = ({ own, wish }: Handles, kind: Kind): boolean =>
    !own && Object.entries(kind.wish).every(([key, value]) => wish[key as keyof typeof wish] === value);

/** What the slider is called that says how light the handle of this number is. */
function lightOf(which: number): string {
    switch (ROLES[which].id) {
        case "ground":
            return say("Light of the background");
        case "accent":
            return say("Light of the accent");
        case "folders":
            return say("Light of the folders");
        case "second":
            return say("Light of the second color");
        case "third":
            return say("Light of the third color");
    }
}
