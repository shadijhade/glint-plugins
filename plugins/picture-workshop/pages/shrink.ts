// "Make smaller…": how good and how large each picture can be so that its file stays below a size.

import { store, ui, type Call, type Content, type Item, type Picture, type View } from "glint";
import { bestBelow, largestBelow } from "../making/below.ts";
import { JPEG, PNG, canBeSeenThrough, canHaveSeveral, isSeenThrough } from "../making/formats.ts";
import { scaled, type Size } from "../making/recipe.ts";
import { say } from "../words.ts";
import { makeEach, nothingYet, type Outcome } from "./batch.ts";
import { faultIn, named, namesField } from "./names.ts";

const KEY = "below";

/** Forms on the web count a kilobyte as a thousand bytes, or as 1,024. What is below the first is below both. */
const KILOBYTE = 1_000;

/** No picture gets fewer pixels than this on its longest side. One that has fewer keeps them. */
const LEAST_SIDE = 32;

/** A picture that is small enough now. */
interface Smaller {
    file: Item;
    size: Size;
    quality?: number;
    /** How many pictures there were in the file. Only the first is in the new one. */
    pages: number;
}

interface State {
    items: Item[];
    /** The most kilobytes of a file. */
    below: number;
    names: string;
    results: Map<Item, Smaller>;
    outcome: Outcome;
}

export async function shrink(call: Call): Promise<View> {
    const below = (await store.get(KEY)) ?? 500;
    const names = say("{name} small");
    const state: State = { items: call.items, below, names, results: new Map(), outcome: nothingYet() };
    return () => view(state, call);
}

function view(state: State, call: Call) {
    const { items, below, names, results } = state;
    const left = stillLarge(state);
    const change = (below: number | null) => {
        state.below = below ?? state.below;
        state.outcome = nothingYet();
        results.clear();
    };
    const label = say("Make {n} pictures smaller", { n: left.length });
    const isOff = left.length === 0 || faultIn(names) !== undefined;
    return ui.page(
        say("Make smaller"),
        ui.number(say("Below"), below, { min: 5, max: 100_000, unit: say("KB"), change }),
        namesField(names, (names) => void (state.names = names)),
        saved(state),
        ui.table(
            [
                { title: say("Picture"), value: (item) => item },
                { title: say("Before"), value: "size", kind: "size" },
                { title: say("After"), value: (item) => results.get(item)?.file.size, kind: "size" },
                { title: say("How"), value: (item) => how(state, item) },
            ],
            items,
        ),
        left.length === 0 && results.size > 0
            ? ui.button(say("Close"), undefined, { main: true })
            : ui.button(label, () => shrinkAll(state, call), { main: true, off: isOff }),
    );
}

function isLarge({ below }: State, { size }: Item): boolean {
    return size > below * KILOBYTE;
}

/** The pictures that are still to become smaller. */
function stillLarge(state: State): Item[] {
    const { items, results, outcome } = state;
    return items.filter((item) => isLarge(state, item) && !results.has(item) && !outcome.failures.has(item));
}

/** How much smaller all files are together. */
function saved({ results }: State): Content {
    if (results.size === 0) return undefined;
    let [before, after] = [0, 0];
    for (const [item, { file }] of results) {
        before += item.size;
        after += file.size;
    }
    return ui.bars([
        [say("Before"), { size: before }],
        [say("After"), { size: after }],
    ]);
}

/** What the table says of how a picture became smaller, or why it didn't. */
function how(state: State, item: Item): string | undefined {
    const smaller = state.results.get(item);
    if (!smaller) return isLarge(state, item) ? state.outcome.failures.get(item) : say("Is below that already");
    const { size, quality, pages } = smaller;
    const pixels = `${size.width} × ${size.height}`;
    const text = quality ? say("{pixels}, quality {quality}%", { pixels, quality }) : pixels;
    if (pages < 2 || !canHaveSeveral(item.type)) return text;
    return say("{how}, only the first of {n} pictures", { how: text, n: pages });
}

async function shrinkAll(state: State, call: Call): Promise<void> {
    const { below, names, results, outcome } = state;
    const items = state.items.filter((item) => isLarge(state, item));
    await store.set(KEY, below);
    await makeEach(call, items, outcome, async (item, number) => {
        const { type, bytes, size, quality, pages } = await shrunk(item, below * KILOBYTE);
        const name = named(names, { name: item.stem, number: number + 1, of: items.length, ...size });
        const file = await item.beside(`${name}.${type}`).write(bytes);
        results.set(item, { file, size, quality, pages });
        call.show();
    });
}

/** The picture in an `item` with at most `most` bytes: as a JPEG, or as a PNG when one can see through it somewhere. */
async function shrunk(item: Item, most: number) {
    const picture = item.picture();
    const size = await picture.size();
    const least = LEAST_SIDE / Math.max(size.width, size.height);
    const isSeeThrough = canBeSeenThrough(item.type) && isSeenThrough(await picture.fit(256).pixels());
    const found = isSeeThrough
        ? await largestBelow(most, least, (part) => resized(picture, size, part).encode("png"))
        : await bestBelow(most, least, (part, quality) => resized(picture, size, part).encode("jpeg", { quality }));
    if (!found) throw new Error(say("It can't be that small"));
    const { type } = isSeeThrough ? PNG : JPEG;
    return { ...found, type, size: scaled(size, found.part), pages: size.pages };
}

function resized(picture: Picture, size: Size, part: number): Picture {
    if (part === 1) return picture;
    const { width, height } = scaled(size, part);
    return picture.resize(width, height);
}
