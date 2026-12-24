// The columns "Dimensions" and "Triangles". They are filled for all files in a folder, so both share what is read.

import { isForPerson, type Item } from "glint";
import { isEmpty } from "./model/measure.ts";
import { frameOf, keptUps } from "./pages/frame.ts";
import { sidesOf, sidesText } from "./pages/numbers.ts";
import { glanceAt, type Glance } from "./read/glance.ts";

/** Glint waits ten seconds for a value, and stops asking when the folder is closed. */
interface Asked {
    readonly signal: AbortSignal;
}

export async function dimensions(item: Item, { signal }: Asked): Promise<string | null> {
    const glance = await glanceOf(item, signal);
    if (!glance?.box || isEmpty(glance.box)) return null;
    return sidesText(sidesOf(glance.box, frameOf(glance, item.type, await keptUps())));
}

/** How many there are. A cloud of points has none. */
export async function triangles(item: Item, { signal }: Asked): Promise<number | null> {
    return (await glanceOf(item, signal))?.triangles || null;
}

/** What is known of the files that were asked for last, by their path, size and time. */
const known = new Map<string, Glance | undefined>();

/** So many files are kept in mind. The columns of a file are asked for one right after the other. */
const MOST_KNOWN = 100;

async function glanceOf(item: Item, signal: AbortSignal): Promise<Glance | undefined> {
    // It would be downloaded for this.
    if (item.isOnline) return undefined;
    const key = [item.path, item.size, item.modified.getTime()].join("|");
    if (known.has(key)) return known.get(key);
    const glance = await orNothing(glanceAt(item, async () => signal.throwIfAborted()));
    const [oldest] = known.keys();
    if (known.size >= MOST_KNOWN) known.delete(oldest);
    known.set(key, glance);
    return glance;
}

/** What `glance` gives, or nothing for a file that can't be read as a model. */
async function orNothing(glance: Promise<Glance | undefined>): Promise<Glance | undefined> {
    try {
        return await glance;
    } catch (error) {
        if (!isForPerson(error)) throw error;
        return undefined;
    }
}
