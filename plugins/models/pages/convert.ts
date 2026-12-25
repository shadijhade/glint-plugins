// "Convert…": writes models in another format next to the old ones, and shows what comes of them.

import { store, ui, type Call, type Content, type View } from "glint";
import type { Frame } from "../model/placed.ts";
import { within } from "../pause.ts";
import { readModel } from "../read/open.ts";
import { say } from "../words.ts";
import { isPlain, isTinted } from "../write/colors.ts";
import { FORMATS, FORMAT_TYPES, whyNot, writeModel, type FormatType } from "../write/formats.ts";
import { canStay } from "../write/stl.ts";
import { closeWhenAllAreWritten, forEach, nothingYet, shownOutcome, type Outcome } from "./batch.ts";
import { frameOf, isSilent, keepUps, keptUps, unitField, upField, type Ups } from "./frame.ts";
import { sidesOf, sidesText } from "./numbers.ts";
import { dressed, lookAt, notesIn, sightField, type Opened, type Sight } from "./opened.ts";
import { SHOWN, Stage } from "./stage.ts";

/** The format of the new files, and what the numbers in them mean when the format doesn't say it. */
interface Target {
    readonly type: FormatType;
    readonly frame: Frame;
}

interface State {
    readonly call: Call;
    readonly stage: Stage;
    readonly sight: Sight;
    readonly outcome: Outcome;
    target: Target;
    /** The unit of the files that don't say theirs. */
    unit: number;
    ups: Ups;
}

const KEY = "convert";

export async function convert(call: Call): Promise<View> {
    const [first] = call.items;
    const state: State = {
        call,
        stage: new Stage(),
        sight: { looked: first, isBusy: true },
        outcome: nothingYet(),
        target: await targetFor(first.type),
        unit: 1,
        ups: await keptUps(),
    };
    const page = () => view(state);
    call.show(page);
    await lookAt(state.sight, first, call);
    state.target = withRoom(state.target, state.sight.shown);
    return page;
}

/** What the person has converted to last. The first time it is what most need: 3MF has room for more than STL. */
async function targetFor(from: string): Promise<Target> {
    const usual: FormatType = from === "stl" ? "3mf" : "stl";
    const kept: Target = { type: usual, frame: { unit: 1, up: "z" }, ...(await store.get(KEY)) };
    return kept.type === from ? { ...kept, type: usual } : kept;
}

/** The same target, unless what is shown is a cloud of points that has no room there. Then it is a format for those. */
function withRoom(target: Target, shown: Opened | undefined): Target {
    if (!shown || whyNot(shown.model, target.type) === undefined) return target;
    return { ...target, type: shown.item.type === "ply" ? "obj" : "ply" };
}

function view(state: State) {
    const { call, sight, outcome, target } = state;
    const { shown, trouble, isBusy } = sight;
    const n = call.items.length;
    const isImpossible = trouble !== undefined || (shown && whyNot(shown.model, target.type) !== undefined);
    return ui.page(
        say("Convert {n} models", { n }),
        shownOutcome(outcome),
        ui.columns(
            [sightField(sight, call), shown && pictureOf(state, shown)],
            [targetFields(state), shown && sourceFields(state, shown), shown && aboutNew(state, shown)],
        ),
        ui.button(say("Convert {n} files", { n }), () => convertAll(state), {
            main: true,
            off: isBusy || (n === 1 && isImpossible),
        }),
    );
}

/** The model as it will be in the new file: without its colors, when there is no room for them. */
function pictureOf({ stage, target, ups }: State, shown: Opened): Content {
    const { up } = frameOf(shown.model, shown.item.type, ups);
    const look = FORMATS[target.type].hasColors ? "own" : "shape";
    return stage.show({ drawing: shown.drawing, up, ...SHOWN, ...dressed(shown, look) }, shown.item.name);
}

function targetFields(state: State): Content {
    const { target } = state;
    const set = (part: Partial<Target>) => {
        state.target = { ...state.target, ...part };
        return store.set(KEY, state.target);
    };
    const { unit, up } = target.frame;
    const formats = FORMAT_TYPES.map((type) => ({ value: type, label: type.toUpperCase() }));
    return [
        ui.choice(say("New format"), target.type, formats, { change: (type) => set({ type }) }),
        !FORMATS[target.type].frame && [
            unitField(say("New unit"), unit, (unit) => set({ frame: { ...state.target.frame, unit } })),
            upField(say("New up axis"), up, (up) => set({ frame: { ...state.target.frame, up } })),
        ],
    ];
}

/** What a file doesn't say, for the person to say it. */
function sourceFields(state: State, { model, item }: Opened): Content {
    if (!isSilent(model)) return undefined;
    const { ups, unit } = state;
    const stand = (up: "y" | "z") => {
        state.ups = { ...ups, [item.type]: up };
        return keepUps(state.ups);
    };
    return [
        model.about.unit === undefined && unitField(say("Old unit"), unit, (unit) => void (state.unit = unit)),
        upField(say("Old up axis"), frameOf(model, item.type, ups).up, stand),
    ];
}

/** What the new file has, and what there is no room for in it. */
function aboutNew({ target: { type, frame }, unit, ups }: State, { model, item, drawing }: Opened): Content {
    const { triangles, points, parts, materials } = model;
    const { hasColors, hasPictures, hasTints, mostParts } = FORMATS[type];
    const format = type.toUpperCase();
    const trouble = whyNot(model, type);
    if (trouble !== undefined) return ui.note(trouble, "bad");
    const from = frameOf(model, item.type, ups, unit);
    const losesPictures = hasColors && !hasPictures && materials.length > 1 && materials.some(({ picture }) => picture);
    return [
        ui.facts([
            [say("New file"), `${item.stem}.${type}`],
            [say("Dimensions"), sidesText(sidesOf(drawing.box, from))],
            triangles.length > 0 ? [say("Triangles"), triangles.length / 3] : [say("Points"), points.length / 3],
        ]),
        !hasColors &&
            !isPlain(model) &&
            ui.note(say("{format} has no room for colors, so they stay behind", { format })),
        losesPictures && ui.note(say("{format} has no room for the pictures on it, so they stay behind", { format })),
        hasColors &&
            !hasTints &&
            !losesPictures &&
            isTinted(model) &&
            ui.note(say("{format} has no room for colors that lie over a picture, so they stay behind", { format })),
        parts.length > mostParts &&
            ui.note(say("{format} has no room for {n} parts, so they become one", { format, n: parts.length })),
        type === "stl" &&
            !canStay(model, from.unit / frame.unit) &&
            ui.note(
                say("{format} has no room for places this far from zero, so the model moves closer to it", { format }),
            ),
        notesIn(model),
        model.about.unread?.map((text) => ui.note(text)),
    ];
}

async function convertAll(state: State): Promise<void> {
    const { call, sight, outcome, target, unit, ups } = state;
    const { type } = target;
    // Each file is read by itself, and the one that is looked at would take its room in memory meanwhile.
    sight.shown = undefined;
    await forEach(call, call.items, outcome, async (item, pause) => {
        const model = await readModel(item, within(pause, 0, 0.5));
        const from = frameOf(model, item.type, ups, unit);
        const to = FORMATS[type].frame ?? target.frame;
        await writeModel(model, { type, from, to }, item, item.stem, within(pause, 0.5, 1));
    });
    closeWhenAllAreWritten(outcome, call);
    if (outcome.failures.size > 0) await lookAt(sight, sight.looked, call);
}
