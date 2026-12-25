// "Check for printing…": what a printer would have trouble with, shown on the model, and a mended copy of it.

import { ui, type Call, type Content, type Item, type Value, type View } from "glint";
import { faultsOf, isMendable, isSound, type Counts, type Faults } from "../check/faults.ts";
import { repaired } from "../check/repair.ts";
import { faultsCoat } from "../draw/coats.ts";
import { inMemory } from "../memory.ts";
import { boxOf } from "../model/measure.ts";
import type { Model, Vector } from "../model/model.ts";
import type { Frame } from "../model/placed.ts";
import { within, type Pause } from "../pause.ts";
import { readModel } from "../read/open.ts";
import { say } from "../words.ts";
import { FORMATS, isFormat, writeModel } from "../write/formats.ts";
import { forEach, nothingYet, shownOutcome, type Outcome } from "./batch.ts";
import { frameOf, keptUps, type Ups } from "./frame.ts";
import { sidesOf, sidesText } from "./numbers.ts";
import { opened } from "./opened.ts";
import { fitText, keptPrinter, plasticText, printerFields, type Measures, type Printer } from "./printer.ts";
import { SHOWN, Stage, type Scene } from "./stage.ts";
import { comparedFaults, faultsFacts, resultOf, verdictOf } from "./verdict.ts";

/** What is found in a model. */
interface Found extends Measures {
    readonly counts: Counts;
    /** Whether it is so small that its numbers may be no millimeters, though nothing says what they are. */
    readonly isSpeck: boolean;
}

/** The mended copy of a file. */
interface Copy {
    readonly file: Item;
    readonly found: Found;
}

/** What the page has. Only one model is in memory at a time, as they can be large. */
interface State {
    readonly call: Call;
    readonly stage: Stage;
    readonly ups: Ups;
    printer: Printer;
    /** Whether the files are still gone over. */
    isBusy: boolean;
    readonly found: Map<Item, Found>;
    readonly checks: Outcome;
    readonly copies: Map<Item, Copy>;
    readonly repairs: Outcome;
    /** The file that is looked at, and what is seen of it, or of its mended copy. */
    looked: Item;
    scene?: Scene;
}

/** A model whose longest side has less than so many millimeters is a speck. */
const SPECK = 2;

/** The colors of what is marked on a model. */
const [RED, ORANGE]: Vector[] = [
    [0.93, 0.2, 0.2],
    [0.95, 0.6, 0.1],
];

export async function checkForPrinting(call: Call): Promise<View> {
    const { items } = call;
    const state: State = {
        call,
        stage: new Stage(),
        ups: await keptUps(),
        printer: await keptPrinter(),
        isBusy: true,
        found: new Map(),
        checks: nothingYet(),
        copies: new Map(),
        repairs: nothingYet(),
        looked: items[0],
    };
    const page = () => view(state);
    call.show(page);
    await checkAll(state);
    return page;
}

/** Goes over the files that aren't checked yet, and shows the first that needs something. One alone is just shown. */
async function checkAll(state: State): Promise<void> {
    const { call, checks, found, ups } = state;
    state.isBusy = true;
    try {
        if (call.items.length === 1) return await look(state, call.items[0]);
        await forEach(call, uncheckedIn(state), checks, async (item, pause) => {
            found.set(item, await foundIn(item, ups, pause));
            call.show();
        });
        const first = firstToSee(state);
        if (first) await look(state, first);
    } finally {
        state.isBusy = false;
    }
}

const uncheckedIn = ({ call, found }: State): Item[] => call.items.filter((item) => !found.has(item));

async function foundIn(file: Item, ups: Ups, pause: Pause): Promise<Found> {
    const model = withSurface(await readModel(file, within(pause, 0, 0.5)));
    return measured(model, await faultsOf(model, within(pause, 0.5, 1)), frameOf(model, file.type, ups));
}

function withSurface(model: Model): Model {
    if (model.triangles.length === 0) throw new Error(say("It has only points, and no surface that could be printed"));
    return model;
}

function measured(model: Model, { counts, surface, volume }: Faults, frame: Frame): Found {
    const sides = sidesOf(boxOf(model), frame);
    return {
        counts,
        sides,
        surface: surface * frame.unit ** 2,
        volume: volume * frame.unit ** 3,
        isSpeck: model.about.unit === undefined && Math.max(...sides) < SPECK,
    };
}

/** The first file with something that a printer would have trouble with, or else the first that could be read. */
function firstToSee({ found }: State): Item | undefined {
    for (const [item, { counts }] of found) {
        if (!isSound(counts)) return item;
    }
    return found.keys().next().value;
}

/** Shows an `item` or its mended copy, and what is wrong with it. */
async function look(state: State, item: Item): Promise<void> {
    const { call, checks, copies, found, ups } = state;
    const file = copies.get(item)?.file ?? item;
    state.looked = item;
    state.scene = undefined;
    call.show();
    if (checks.failures.has(item)) return;
    const { model, drawing, own } = await opened(file, (done, of) => call.progress(done, of, file.name));
    const frame = frameOf(withSurface(model), file.type, ups);
    state.scene = { drawing, up: frame.up, ...SHOWN, coat: own };
    call.show();
    const faults = await inMemory(() => faultsOf(model, () => call.progress(say("Looking for faults"))));
    if (file === item) found.set(item, measured(model, faults, frame));
    state.scene = { ...state.scene, ...marked(faults) };
}

/** What shows the faults on a model. One without any looks as it is. */
function marked({ counts, isTurned, openEdges, crowdedEdges, holesAt }: Faults): Partial<Scene> {
    if (isSound(counts)) return {};
    const marks = [
        { color: ORANGE, edges: crowdedEdges },
        { color: RED, edges: openEdges, places: holesAt },
    ];
    return { coat: faultsCoat(isTurned), marks };
}

/** Writes a mended copy next to each file that needs one, and shows that of the file that is looked at. */
async function repair(state: State): Promise<void> {
    const { call, copies, repairs, ups } = state;
    // The one that is looked at would take its room in memory meanwhile.
    state.scene = undefined;
    call.show();
    await forEach(call, brokenIn(state), repairs, async (item, pause) => {
        const file = await mend(item, ups, within(pause, 0, 0.8));
        // It is read again, so what the page says is true for the file.
        copies.set(item, { file, found: await foundIn(file, ups, within(pause, 0.8, 1)) });
        call.show();
    });
    await look(state, state.looked);
}

async function mend(item: Item, ups: Ups, pause: Pause): Promise<Item> {
    const model = await readModel(item, within(pause, 0, 0.3));
    const from = frameOf(model, item.type, ups);
    const type = isFormat(item.type) ? item.type : "glb";
    const to = FORMATS[type].frame ?? from;
    const mended = await repaired(model, within(pause, 0.3, 0.8));
    return writeModel(
        mended,
        { type, from, to },
        item,
        say("{name} repaired", { name: item.stem }),
        within(pause, 0.8, 1),
    );
}

/** The files with something that can be mended, and that isn't mended yet. */
function brokenIn({ found, copies }: State): Item[] {
    return Array.from(found)
        .filter(([item, { counts }]) => isMendable(counts) && !copies.has(item))
        .map(([item]) => item);
}

function view(state: State) {
    const { call, isBusy, scene, stage, looked, checks, repairs } = state;
    const broken = brokenIn(state).length;
    const trouble = checks.failures.get(looked);
    const isComplete = uncheckedIn(state).length === checks.failures.size;
    return ui.page(
        say("Check {n} models for printing", { n: call.items.length }),
        repairs.failures.size > 0 && shownOutcome(repairs),
        call.items.length > 1 && listOf(state),
        scene && ui.columns([stage.show(scene, looked.name), legendOf(scene)], resultFor(state)),
        trouble !== undefined && ui.note(trouble, "bad"),
        // These two are there when the person has stopped something.
        !isBusy && !isComplete && ui.button(say("Go on checking"), () => checkAll(state)),
        !isBusy && isComplete && !scene && !trouble && ui.button(say("Show it"), () => look(state, looked)),
        ui.button(say("Repair {n} models", { n: broken || 1 }), () => repair(state), {
            main: true,
            off: isBusy || broken === 0,
        }),
    );
}

/** What the colors on the model say. */
function legendOf({ marks }: Scene): Content {
    return (
        marks && say("Red: holes, and triangles that face inwards. Orange: edges that more than two triangles share.")
    );
}

/** The last thing that is known of an item: of its mended copy, if there is one. */
const latest = ({ copies, found }: State, item: Item): Found | undefined => copies.get(item)?.found ?? found.get(item);

/** What is known of the file that is looked at, and the printer. */
function resultFor(state: State): Content {
    const { printer, looked, found, copies } = state;
    const before = found.get(looked);
    const now = latest(state, looked);
    const copy = copies.get(looked);
    return [
        copy && before ? aboutCopy(copy, before) : now && verdictOf(now.counts),
        now?.isSpeck &&
            ui.note(say("It is tiny. If its numbers aren't millimeters, convert it and choose its unit there"), "warn"),
        now &&
            ui.facts([
                [say("Dimensions"), sidesText(now.sides)],
                [say("Loose parts"), now.counts.loose > 1 ? now.counts.loose : null],
                ...(copy ? [] : faultsFacts(now.counts)),
            ]),
        printerFields(printer, (part) => (state.printer = { ...state.printer, ...part })),
        now &&
            ui.facts([
                [say("Fits the printer"), fitText(now.sides, printer)],
                [say("Plastic"), plasticFor([now], printer)],
            ]),
    ];
}

function aboutCopy({ file, found: { counts } }: Copy, before: Found): Content {
    const { name } = file;
    const note = isSound(counts)
        ? ui.note(say("“{name}” is written, and a printer can make it", { name }), "good")
        : ui.note(say("“{name}” is written, but not everything could be mended", { name }), "warn");
    return [note, comparedFaults(before.counts, counts)];
}

/** How much plastic the models take, or nothing when that can't be told, as one of them has holes. */
function plasticFor(models: readonly Found[], printer: Printer): Value {
    return models.every(({ counts }) => counts.holes === 0) ? plasticText(models, printer) : null;
}

/** All files with what is found in them. One can be chosen to be looked at. */
function listOf(state: State): Content {
    const { call, checks, isBusy, looked, printer } = state;
    const choose = (item?: Item) => item && look(state, item);
    const known = call.items.map((item) => latest(state, item)).filter((one) => one !== undefined);
    const all = known.length > 1 ? plasticFor(known, printer) : null;
    const of = (value: (found: Found) => Value) => (item: Item) => {
        const found = latest(state, item);
        return found && value(found);
    };
    return [
        ui.table(
            [
                { title: say("File"), value: (item) => item },
                {
                    title: say("Result"),
                    value: (item) => checks.failures.get(item) ?? of(({ counts }) => resultOf(counts))(item),
                },
                { title: say("Dimensions"), value: of(({ sides }) => sidesText(sides)) },
                { title: say("Fits the printer"), value: of(({ sides }) => fitText(sides, printer)) },
                { title: say("Plastic"), value: of((found) => plasticFor([found], printer)) },
            ],
            call.items,
            isBusy ? {} : { pick: "one", picked: [looked], change: ([item]) => choose(item), open: choose },
        ),
        all !== null && ui.facts([[say("Plastic for all of them"), all]]),
    ];
}
