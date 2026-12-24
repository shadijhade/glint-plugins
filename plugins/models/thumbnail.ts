// The thumbnails: a model as one sees it first in the preview, without a ground behind it, and the picture of a print that
// a slicer has put into its G-code.

import { isForPerson, type Item, type Thumbnail } from "glint";
import { inMemory } from "./memory.ts";
import { frameOf, keptUps } from "./pages/frame.ts";
import { opened } from "./pages/opened.ts";
import { CORNER } from "./pages/stage.ts";
import { reading } from "./read/open.ts";
import { slicedIn } from "./read/sliced.ts";
import { pictureIn } from "./read/threemf.ts";

/** How many pixels Glint has room for each way. It stops asking once the file is out of sight. */
interface Asked {
    readonly size: number;
    readonly signal: AbortSignal;
}

/** The most bytes of a file that is drawn: two are at a time, beside what is on a page. A 3MF is packed. */
const [MOST, MOST_OF_3MF] = [128 << 20, 24 << 20];

/** A 3MF that is too large, or has no model in it, shows what the program drew that wrote it. */
export async function thumbnail(item: Item, asked: Asked): Promise<Thumbnail> {
    const isPackage = item.type === "3mf";
    const isDrawn = item.size <= (isPackage ? MOST_OF_3MF : MOST);
    const picture = isDrawn ? await orNothing(item, () => drawn(item, asked)) : undefined;
    return picture ?? (isPackage ? orNothing(item, () => pictureIn(item)) : undefined);
}

export const sliced = (item: Item, { size }: Asked): Promise<Thumbnail> => orNothing(item, () => slicedIn(item, size));

async function drawn(item: Item, { size, signal }: Asked): Promise<Thumbnail> {
    const { model, drawing, own } = await opened(item, async () => signal.throwIfAborted());
    const { up } = frameOf(model, item.type, await keptUps());
    return drawing.draw({ view: CORNER, up, width: size, height: size, coat: own, isFitted: true });
}

/** What `make` gives of an `item`, or nothing when that is broken, too large or has nothing to see in it. */
async function orNothing(item: Item, make: () => Promise<Thumbnail>): Promise<Thumbnail> {
    try {
        return await inMemory(() => reading(item, make));
    } catch (error) {
        if (!isForPerson(error)) throw error;
        return undefined;
    }
}
