// "Mark…": a logo or some words on every picture.

import { folders, store, ui, type Call, type Content, type Item, type Picture, type View } from "glint";
import { formatFor } from "../making/formats.ts";
import { cornersOn, sizeOn, type Placing } from "../making/placing.ts";
import { logoStamp, wordStamp, type Stamp } from "../making/stamps.ts";
import { say } from "../words.ts";
import { closeWhenAllAreMade, leftOf, makeEach, nothingYet, reasonOf, shownOutcome, type Outcome } from "./batch.ts";
import { faultIn, named, namesField } from "./names.ts";
import { MOST_CHOICES, firstOnly, pictureField } from "./settings.ts";

const KEY = "mark";

/** The types of the files in a picked folder that can be a logo. */
const LOGO_TYPES = ["png", "svg", "webp", "gif", "jpg", "jpeg", "bmp"];

/** The quality of the new files. Nobody marks a picture to have a smaller one. */
const QUALITY = 92;

/** How large the picture on the page is at most. */
const LOOK_SIDE = 1600;

/** What the person has set. */
interface Settings extends Placing {
    /** The mark when there is no logo. */
    words: string;
    names: string;
}

interface State {
    items: Item[];
    settings: Settings;
    /** What can be a logo: those in the picked folders, and the chosen pictures. */
    logos: Item[];
    logo?: Item;
    /** The picture that is looked at, and how it is with the mark, or why that can't be seen. */
    looked: Item;
    look: { picture?: Picture; trouble?: string; pages?: number };
    outcome: Outcome;
}

export async function mark(call: Call): Promise<View> {
    const { items } = call;
    const { logo: path, ...kept } = (await store.get(KEY)) ?? {};
    const logos = await logosFor(items, path);
    const marks = marksFor(items, logos);
    const logo = marks.find((item) => item.path === path) ?? likeliest(marks);
    const looked = items.find((item) => item.path !== logo?.path) ?? items[0];
    const settings = { ...firstSettings(), ...kept };
    const state: State = { items, settings, logos, logo, looked, look: {}, outcome: nothingYet() };
    const page = () => view(state, call);
    call.show(page);
    await look(state);
    return page;
}

/** The settings as they are the first time. */
function firstSettings(): Settings {
    return {
        words: `© ${new Date().getFullYear()}`,
        names: say("{name} marked"),
        where: "bottom right",
        part: 25,
        distance: 3,
        solid: 70,
    };
}

/**
 * What can be a logo: all pictures in the picked folders, and one of several that are chosen. These can be more than a
 * field has room for. So the logo at this `path` comes first, or what is in the folder there, and among them what is
 * called a logo.
 */
async function logosFor(items: readonly Item[], path?: string): Promise<Item[]> {
    const groups: Item[][] = [];
    for (const folder of await folders.all()) {
        try {
            groups.push((await folder.list()).filter(({ type }) => LOGO_TYPES.includes(type)));
        } catch (error) {
            // It can be on a drive that isn't there today. Then the logo isn't offered, and that is all.
            reasonOf(error);
        }
    }
    if (items.length > 1) groups.push([...items]);
    // A folder with thousands of photos comes last, so that it leaves no logo out. One choice is for words.
    const all = groups.sort((one, other) => one.length - other.length).flat();
    const wanted = all.filter((item) => item.path === path || item.parent === path);
    const inOrder = [wanted, all].flatMap((some) => [...some.filter(isCalledLogo), ...some]);
    const logos = new Map(inOrder.map((item) => [item.path, item]));
    return [...logos.values()].slice(0, MOST_CHOICES - 1);
}

/** Those of the `logos` that can mark the `items`. A picture that is chosen alone is there to be marked itself. */
function marksFor(items: readonly Item[], logos: readonly Item[]): readonly Item[] {
    return items.length > 1 ? logos : logos.filter(({ path }) => path !== items[0].path);
}

function isCalledLogo({ stem }: Item): boolean {
    return /logo|watermark/i.test(stem);
}

/** The logo among these pictures, if one of them is called so. */
function likeliest(logos: readonly Item[]): Item | undefined {
    return logos.find(isCalledLogo);
}

/** Puts the mark on the picture that is looked at. */
async function look(state: State): Promise<void> {
    const { looked, logo, settings } = state;
    // When the person changes something before this is there, another one takes its place, and nobody sees it any more.
    const coming: State["look"] = {};
    state.look = coming;
    try {
        const picture = await withStamp(looked, await stampOf(logo, settings), settings);
        coming.picture = picture.fit(LOOK_SIDE);
        coming.pages = (await looked.picture().size()).pages;
    } catch (error) {
        coming.trouble = reasonOf(error);
    }
}

async function stampOf(logo: Item | undefined, { words }: Settings): Promise<Stamp> {
    return logo ? logoStamp(logo) : wordStamp(words);
}

async function withStamp(item: Item, stamp: Stamp, placing: Placing): Promise<Picture> {
    const picture = item.picture();
    const size = await picture.size();
    const own = sizeOn(size, stamp.size, placing.part);
    const drawn = await stamp.draw(own);
    const corners = cornersOn(size, own, placing);
    return corners.reduce((marked, { x, y }) => marked.put(drawn, x, y, placing.solid), picture);
}

function view(state: State, call: Call) {
    const { looked, logo, settings, outcome } = state;
    const items = toMark(state);
    const isOff = items.length === 0 || (!logo && !settings.words.trim()) || faultIn(settings.names) !== undefined;
    return ui.page(
        say("Mark {n} pictures", { n: items.length }),
        shownOutcome(outcome),
        ui.columns(
            [
                pictureField(items, looked, (item) => lookAt(state, item)),
                lookedAt(state),
                namesField(settings.names, (names) => follow(state, { names })),
            ],
            [logoFields(state), placingFields(state)],
        ),
        ui.button(say("Mark {n} pictures", { n: leftOf(items, outcome).length }), () => markAll(state, call), {
            main: true,
            off: isOff,
        }),
    );
}

function lookedAt({ looked, look: { picture, pages = 1, trouble } }: State): Content {
    if (trouble !== undefined) return ui.note(trouble, "bad");
    return picture ? [firstOnly(looked, pages), ui.picture(picture, looked.name)] : ui.progress(looked.name);
}

/** The pictures that get the mark: all but the logo. */
function toMark({ items, logo }: State): Item[] {
    return items.filter(({ path }) => path !== logo?.path);
}

function lookAt(state: State, item: Item): Promise<void> {
    state.looked = item;
    return look(state);
}

/** Has other settings from now on, with which nothing is made yet. */
function follow(state: State, settings: Partial<Settings>): void {
    state.settings = { ...state.settings, ...settings };
    state.outcome = nothingYet();
}

function logoFields(state: State): Content {
    const { logos, logo, settings } = state;
    const choices = [
        { value: "", label: say("Words") },
        ...logos.map(({ path, name }) => ({ value: path, label: name })),
    ];
    const use = (logo: Item | undefined) => {
        state.logo = logo;
        state.outcome = nothingYet();
        const [other = state.looked] = toMark(state);
        return lookAt(state, state.looked.path === logo?.path ? other : state.looked);
    };
    const pick = async () => {
        const folder = await folders.pick(say("The folder with your logo"));
        if (!folder) return;
        const logos = await logosFor(state.items, folder.path);
        const inIt = logos.filter(({ parent }) => parent === folder.path);
        if (inIt.length === 0) throw new Error(say("There are no pictures in “{name}”", { name: folder }));
        state.logos = logos;
        const marks = marksFor(state.items, inIt);
        await use(likeliest(marks) ?? marks[0] ?? inIt[0]);
    };
    return [
        logos.length > 0 &&
            ui.choice(say("Mark with"), logo?.path ?? "", choices, {
                change: (path) => use(state.logos.find((item) => item.path === path)),
            }),
        !logo &&
            ui.input(say("Words"), settings.words, {
                change: (words) => {
                    follow(state, { words });
                    return look(state);
                },
            }),
        ui.button(say("Pick a folder with your logo…"), pick, { icon: "folder-open" }),
    ];
}

function placingFields(state: State): Content {
    const { where, part, distance, solid } = state.settings;
    const set = (placing: Partial<Placing>) => {
        follow(state, placing);
        return look(state);
    };
    const places = [
        { value: "top left", label: say("Top left") },
        { value: "top right", label: say("Top right") },
        { value: "bottom left", label: say("Bottom left") },
        { value: "bottom right", label: say("Bottom right") },
        { value: "middle", label: say("In the middle") },
        { value: "all over", label: say("All over") },
    ] as const;
    const between = where === "all over" ? say("Room between them") : say("Distance from the edge");
    return [
        ui.choice(say("Where"), where, places, { change: (where) => set({ where }) }),
        ui.slider(say("Size"), part, { min: 5, unit: "%", change: (part) => set({ part }) }),
        where !== "middle" &&
            ui.slider(between, distance, {
                id: "distance",
                max: 30,
                unit: "%",
                change: (distance) => set({ distance }),
            }),
        ui.slider(say("How solid it is"), solid, { min: 5, unit: "%", change: (solid) => set({ solid }) }),
    ];
}

async function markAll(state: State, call: Call): Promise<void> {
    const { logo, settings, outcome } = state;
    await store.set(KEY, { ...settings, logo: logo?.path });
    const stamp = await stampOf(logo, settings);
    const items = toMark(state);
    await makeEach(call, items, outcome, async (item, number) => {
        const picture = await withStamp(item, stamp, settings);
        const { as, type } = formatFor(item.type);
        const about = { name: item.stem, number: number + 1, of: items.length, ...(await picture.size()) };
        const bytes = await picture.encode(as, { quality: QUALITY });
        await item.beside(`${named(settings.names, about)}.${type}`).write(bytes);
    });
    closeWhenAllAreMade(outcome, call);
}
