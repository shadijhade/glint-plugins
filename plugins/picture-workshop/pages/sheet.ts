// "Contact sheet…": many pictures with their names on a sheet, or on as many sheets as it takes.

import { app, pictureOf, store, ui, type Call, type Content, type Item, type Picture, type View } from "glint";
import { JPEG, PNG, canBeSeenThrough } from "../making/formats.ts";
import { PAPERS, layOut, placeIn, type Area, type SheetSettings } from "../making/layout.ts";
import { lettering, type Line } from "../making/lettering.ts";
import { inkOn, plain } from "../making/plain.ts";
import { scaled, type Size } from "../making/recipe.ts";
import { say } from "../words.ts";
import { fewAtOnce, reasonOf, shownFailures } from "./batch.ts";
import { colorField } from "./settings.ts";

const KEY = "sheet";

/** The settings as they are the first time. */
const FIRST: SheetSettings = {
    paper: "a4",
    columns: 4,
    rows: 5,
    space: 2,
    ground: "#ffffff",
    hasNames: true,
    heading: "",
    format: "jpg",
};

/** The most pictures on a sheet. Glint does 200 steps with one at most: two for each picture, and three besides. */
const MOST_ON_ONE = 98;

/** How large the sheet on the page is on its longest side, and the most that a picture on it needs. */
const LOOK_SIDE = 1200;
const LOOK_AREA = { x: 0, y: 0, width: 400, height: 400 };

/** The line around it there, as nobody sees where a white sheet ends on a white page. */
const LINE = 3;
const LINE_COLOR = "#b4b4b4";

/** The quality of a sheet, and that of the pictures for it, on which nobody should see that they were written twice. */
const QUALITY = 92;
const SMALL_QUALITY = 95;

/** A picture that is no larger than its place on a sheet. */
interface Small {
    item: Item;
    size: Size;
    bytes: Uint8Array<ArrayBuffer>;
}

interface State {
    items: Item[];
    settings: SheetSettings;
    /** Small pictures for the look at the first sheet. */
    looks: Map<Item, Small>;
    /** What is wrong with the pictures that can't be read. */
    failures: Map<Item, string>;
}

export async function sheet(call: Call): Promise<View> {
    const settings = { ...FIRST, ...(await store.get(KEY)) };
    const state: State = { items: call.items, settings, looks: new Map(), failures: new Map() };
    const page = () => view(state, call);
    call.show(page);
    await look(state, call);
    return page;
}

/** Reads the pictures of the first sheet that aren't there yet. The page shows each row of them as it comes. */
async function look({ items, settings, looks, failures }: State, { show }: Call): Promise<void> {
    const { columns, rows } = settings;
    const first = items.slice(0, columns * rows);
    const missing = first.filter((item) => !looks.has(item) && !failures.has(item));
    for (let begin = 0; begin < missing.length; begin += columns) {
        await fewAtOnce(missing.slice(begin, begin + columns), (item) => read(item, LOOK_AREA, looks, failures));
        show();
    }
}

/** Reads the picture in `item` as large as an `area` has room for it, or notes what is wrong with it. */
async function read(item: Item, area: Area, into: Map<Item, Small>, failures: Map<Item, string>): Promise<void> {
    try {
        const picture = item.picture();
        const { width, height } = placeIn(area, await picture.size());
        const { as } = canBeSeenThrough(item.type) ? PNG : JPEG;
        const bytes = await picture.resize(width, height).encode(as, { quality: SMALL_QUALITY });
        into.set(item, { item, size: { width, height }, bytes });
    } catch (error) {
        failures.set(item, reasonOf(error));
    }
}

function view(state: State, call: Call) {
    const { items, settings, looks, failures } = state;
    const set = (change: Partial<SheetSettings>) => {
        state.settings = { ...state.settings, ...change };
        return look(state, call);
    };
    const perSheet = settings.columns * settings.rows;
    const paper = PAPERS[settings.paper];
    const size = scaled(paper, LOOK_SIDE / Math.max(paper.width, paper.height));
    const first = items.flatMap((item) => looks.get(item) ?? []).slice(0, perSheet);
    const lined = drawn(settings, size, first).on(size.width + 2 * LINE, size.height + 2 * LINE, LINE_COLOR);
    const count = items.length - failures.size;
    const sheets = Math.ceil(count / perSheet);
    const label = say("Make {n} sheets", { n: sheets });
    return ui.page(
        say("Contact sheet"),
        shownFailures(failures),
        ui.columns(
            [
                ui.picture(lined, say("The first sheet")),
                ui.facts([
                    [say("Pictures"), count],
                    [say("Sheets"), sheets],
                ]),
            ],
            fieldsOf(settings, set),
        ),
        ui.button(label, () => makeSheets(state, call), { main: true, off: count === 0 }),
    );
}

function fieldsOf(settings: SheetSettings, set: (change: Partial<SheetSettings>) => unknown): Content {
    const { paper, columns, rows, space, ground, hasNames, heading, format } = settings;
    const papers = [
        { value: "a4", label: say("A4 upright") },
        { value: "a4 across", label: say("A4 across") },
        { value: "letter", label: say("Letter upright") },
        { value: "letter across", label: say("Letter across") },
        { value: "screen", label: say("Screen") },
    ] as const;
    const formats = [
        { value: "jpg", label: JPEG.title },
        { value: "png", label: PNG.title },
    ] as const;
    // How many there can be beside so many of the others.
    const most = (others: number) => Math.min(12, Math.floor(MOST_ON_ONE / others));
    return [
        ui.choice(say("Sheet"), paper, papers, { change: (paper) => set({ paper }) }),
        ui.slider(say("Columns"), columns, { min: 1, max: most(rows), change: (columns) => set({ columns }) }),
        ui.slider(say("Rows"), rows, { min: 1, max: most(columns), change: (rows) => set({ rows }) }),
        ui.slider(say("Room between them"), space, { max: 5, step: 0.5, unit: "%", change: (space) => set({ space }) }),
        colorField(say("Ground"), ground, (ground) => set({ ground })),
        ui.switch(say("Names below the pictures"), hasNames, { change: (hasNames) => set({ hasNames }) }),
        ui.input(say("Heading"), heading, { change: (heading) => set({ heading }) }),
        ui.choice(say("Format"), format, formats, { change: (format) => set({ format }) }),
    ];
}

/** A sheet of this `size` with the `pictures` on it. */
function drawn(settings: SheetSettings, size: Size, pictures: readonly Small[]): Picture {
    const { areas, letters, headLetters, nameFoot, headFoot } = layOut(settings, size, app.isRightToLeft);
    const lines: Line[] = [];
    if (settings.heading.trim()) {
        const middle = { x: size.width / 2, width: size.width * 0.9 };
        lines.push({ text: settings.heading, y: headFoot, letters: headLetters, ...middle });
    }
    let sheet = plain(size.width, size.height, settings.ground);
    for (const [number, picture] of pictures.entries()) {
        const area = areas[number];
        const { x, y, width, height } = placeIn(area, picture.size);
        sheet = sheet.put(pictureOf(picture.bytes).resize(width, height), x, y);
        if (settings.hasNames) {
            const middle = { x: area.x + area.width / 2, width: area.width };
            lines.push({ text: picture.item.name, y: y + height + nameFoot, letters, ...middle });
        }
    }
    return lines.length > 0 ? sheet.put(lettering(size, lines, inkOn(settings.ground)), 0, 0) : sheet;
}

async function makeSheets(state: State, call: Call): Promise<void> {
    const { items, settings, failures } = state;
    await store.set(KEY, settings);
    const paper = PAPERS[settings.paper];
    const { as, type } = settings.format === "png" ? PNG : JPEG;
    const isOne = items.length - failures.size <= settings.columns * settings.rows;
    let made = 0;
    for await (const pictures of filledSheets(state, call)) {
        made += 1;
        const name = isOne ? say("Contact sheet") : `${say("Contact sheet")} ${made}`;
        const bytes = await drawn(settings, paper, pictures).encode(as, { quality: QUALITY });
        await items[0].beside(`${name}.${type}`).write(bytes);
    }
    if (made > 0) call.notify(say("{n} sheets are made", { n: made }));
    if (failures.size === 0) call.close();
}

/** The pictures of one sheet after another. One that can't be read leaves no gap: the next takes its place. */
async function* filledSheets({ items, settings, failures }: State, { progress }: Call): AsyncGenerator<Small[]> {
    const { areas } = layOut(settings, PAPERS[settings.paper], app.isRightToLeft);
    const left = items.filter((item) => !failures.has(item));
    const waiting: Small[] = [];
    for (let begun = 0; begun < left.length; begun += areas.length) {
        const next = left.slice(begun, begun + areas.length);
        const found = new Map<Item, Small>();
        await fewAtOnce(next, async (item) => {
            await progress(begun + found.size, left.length, item.name);
            await read(item, areas[0], found, failures);
        });
        waiting.push(...next.flatMap((item) => found.get(item) ?? []));
        if (waiting.length >= areas.length) yield waiting.splice(0, areas.length);
    }
    if (waiting.length > 0) yield waiting;
}
