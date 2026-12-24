// "Save pictures…": a PNG of each model as the person turns it, in a size and on a background of their choice.

import { store, ui, type Call, type Content, type View } from "glint";
import type { Up } from "../model/model.ts";
import { say } from "../words.ts";
import { closeWhenAllAreWritten, forEach, nothingYet, shownOutcome, type Outcome } from "./batch.ts";
import { frameOf, isSilent, keepUps, keptUps, upField, type Ups } from "./frame.ts";
import { dressed, lookAt, lookField, opened, sightField, type Look, type Opened, type Sight } from "./opened.ts";
import { SHOWN, Stage, type Scene } from "./stage.ts";

interface Size {
    readonly width: number;
    readonly height: number;
}

interface Settings extends Size {
    readonly ground: "none" | "white" | "dark" | "other";
    /** The color behind the model, for "other". */
    readonly color: string;
    readonly look: Look;
}

interface State {
    readonly call: Call;
    readonly stage: Stage;
    readonly sight: Sight;
    readonly outcome: Outcome;
    settings: Settings;
    ups: Ups;
}

const FIRST: Settings = { width: 1600, height: 1200, ground: "white", color: "#1d4ed8", look: "own" };

const KEY = "pictures";

/** The most pixels a picture can have. */
const MOST_PIXELS = 9_000_000;

/** How many bytes it takes to draw a pixel, and to draw a triangle, and how many there can be in all. */
const [PIXEL, TRIANGLE, MOST_BYTES] = [48, 40, 700e6];

export async function savePictures(call: Call): Promise<View> {
    const [first] = call.items;
    const state: State = {
        call,
        stage: new Stage(),
        sight: { looked: first, isBusy: true },
        outcome: nothingYet(),
        settings: { ...FIRST, ...(await store.get(KEY)) },
        ups: await keptUps(),
    };
    const page = () => view(state);
    call.show(page);
    await lookAt(state.sight, first, call);
    return page;
}

function view(state: State) {
    const { call, sight, stage, outcome, settings } = state;
    const { shown, trouble, isBusy } = sight;
    const n = call.items.length;
    return ui.page(
        say("Save pictures of {n} models", { n }),
        shownOutcome(outcome),
        ui.columns(
            [sightField(sight, call), shown && stage.show(sceneOf(state, shown, small(settings)), shown.item.name)],
            settingsFields(state),
        ),
        ui.button(say("Save {n} pictures", { n }), () => saveAll(state), {
            main: true,
            off: isBusy || isTooLarge(settings) || (n === 1 && trouble !== undefined),
        }),
    );
}

const isTooLarge = ({ width, height }: Size): boolean => width * height > MOST_PIXELS;

/** The size of a picture on the page, in the shape of the one that is saved. */
function small({ width, height }: Size): Size {
    const scale = Math.min(SHOWN.width / Math.max(width, height), 1);
    return { width: Math.ceil(width * scale), height: Math.ceil(height * scale) };
}

function sceneOf({ settings, ups }: State, shown: Opened, { width, height }: Size): Scene {
    const { ground, color, look } = settings;
    const { up } = frameOf(shown.model, shown.item.type, ups);
    const behind = { white: "#ffffff", dark: "#1c1c1e", other: color };
    return {
        ...dressed(shown, look),
        drawing: shown.drawing,
        up,
        width,
        height,
        isFitted: true,
        finish: (picture) => (ground === "none" ? picture : picture.on(width, height, behind[ground])),
    };
}

function settingsFields(state: State): Content {
    const { settings, sight, ups } = state;
    const { shown } = sight;
    const set = (part: Partial<Settings>) => {
        state.settings = { ...settings, ...part };
        return store.set(KEY, state.settings);
    };
    const side = (label: string, name: keyof Size) => {
        const wrong = isTooLarge(settings) ? say("The picture is too large") : undefined;
        const typed = (pixels: number | null) => (pixels === null ? undefined : set({ [name]: Math.round(pixels) }));
        return ui.number(label, settings[name], { min: 16, max: 8000, unit: "px", wrong, change: typed });
    };
    const grounds = [
        { value: "none", label: say("Transparent") },
        { value: "white", label: say("White") },
        { value: "dark", label: say("Dark") },
        { value: "other", label: say("Another color") },
    ] as const;
    return [
        side(say("Width"), "width"),
        side(say("Height"), "height"),
        ui.choice(say("Background"), settings.ground, grounds, { change: (ground) => set({ ground }) }),
        settings.ground === "other" &&
            ui.input(say("Color"), settings.color, {
                hint: say("As #ffffff for white, or #000000 for black"),
                change: (color) => (/^#[\da-f]{6}$/i.test(color) ? set({ color }) : undefined),
            }),
        shown && lookField(shown, settings.look, (look) => set({ look })),
        shown &&
            isSilent(shown.model) &&
            upField(say("Up axis"), frameOf(shown.model, shown.item.type, ups).up, (up) => stand(state, shown, up)),
        shown && ui.facts([[say("New file"), `${shown.item.stem}.png`]]),
    ];
}

function stand(state: State, { item }: Opened, up: Up): Promise<void> {
    state.ups = { ...state.ups, [item.type]: up };
    return keepUps(state.ups);
}

async function saveAll(state: State): Promise<void> {
    const { call, stage, sight, outcome, settings } = state;
    // Each file is read by itself, and the one that is looked at would take its room in memory meanwhile.
    sight.shown = undefined;
    await forEach(call, call.items, outcome, async (item, pause) => {
        const read = await opened(item, pause);
        const triangles = read.model.triangles.length / 3;
        if (settings.width * settings.height * PIXEL + triangles * TRIANGLE > MOST_BYTES) {
            throw new Error(say("The picture is too large for a model with {n} triangles", { n: triangles }));
        }
        const picture = stage.pictureOf(sceneOf(state, read, settings));
        await item.beside(`${item.stem}.png`).write(await picture.encode("png"));
    });
    closeWhenAllAreWritten(outcome, call);
    if (outcome.failures.size > 0) await lookAt(sight, sight.looked, call);
}
