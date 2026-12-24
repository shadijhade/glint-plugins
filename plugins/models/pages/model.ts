// The preview "Model": the model to turn, and what there is to know about it.

import { isForPerson, ui, type Content, type Look as Call, type Value, type View } from "glint";
import { faultsOf } from "../check/faults.ts";
import { inMemory } from "../memory.ts";
import type { Up } from "../model/model.ts";
import type { Frame } from "../model/placed.ts";
import type { Pause } from "../pause.ts";
import { say } from "../words.ts";
import { frameOf, isSilent, keepUps, keptUps, upField } from "./frame.ts";
import { sidesOf, sidesText, surfaceText, volumeText } from "./numbers.ts";
import { dressed, lookField, notesIn, opened, type Look, type Opened } from "./opened.ts";
import { SHOWN, Stage } from "./stage.ts";

/** What takes a while to find out, in the unit of the file. The page is drawn for each movement, so it is done once. */
interface Found {
    readonly holes: number;
    readonly surface: number;
    readonly volume: number;
}

export async function model({ item, show, progress }: Call): Promise<View> {
    const shown = await opened(item, (done, of) => progress(done, of, item.name));
    const { model, drawing } = shown;
    const stage = new Stage();
    let ups = await keptUps();
    let look: Look = "own";
    let found: Found | undefined;
    /** Why nothing is found out. */
    let trouble: string | undefined;

    function stand(up: Up) {
        ups = { ...ups, [item.type]: up };
        return keepUps(ups);
    }

    const page = () => {
        const frame = frameOf(model, item.type, ups);
        return [
            stage.show({ drawing, up: frame.up, ...SHOWN, ...dressed(shown, look) }, item.name),
            lookField(shown, look, (to) => void (look = to)),
            factsOf(shown, frame, found),
            trouble && ui.note(trouble),
            notesIn(model),
            isSilent(model) && upField(say("Up axis"), frame.up, stand),
        ];
    };
    // The person can turn it already while the rest is calculated.
    show(page);
    if (model.triangles.length === 0) return page;
    try {
        found = await inMemory(() => foundIn(shown, () => progress(say("Looking for holes"))));
    } catch (error) {
        if (!isForPerson(error)) throw error;
        trouble = error.message;
    }
    return page;
}

async function foundIn({ model }: Opened, pause: Pause): Promise<Found> {
    const { counts, surface, volume } = await faultsOf(model, pause);
    return { holes: counts.holes, surface, volume };
}

function factsOf({ model, drawing: { box } }: Opened, frame: Frame, found?: Found): Content {
    const { about, triangles, points, parts, materials } = model;
    const names = materials.map(({ name }) => shortened(name)).filter(Boolean);
    const facts: [string, Value][] = [
        [say("Dimensions"), sidesText(sidesOf(box, frame))],
        triangles.length > 0 ? [say("Triangles"), triangles.length / 3] : [say("Points"), points.length / 3],
        [say("Parts"), parts.length > 1 ? parts.length : null],
        [say("Materials"), names.length > 3 ? names.length : names.join(", ") || null],
        [say("Made with"), shortened(about.madeWith)],
        [say("Title"), shortened(about.title)],
        [say("Author"), shortened(about.author)],
    ];
    if (found) {
        const { holes, surface, volume } = found;
        facts.push(
            [say("Surface"), surfaceText(surface * frame.unit ** 2)],
            [say("Volume"), holes === 0 ? volumeText(volume * frame.unit ** 3) : null],
            [say("Closed"), holes === 0 ? say("Yes") : { chip: say("{n} holes", { n: holes }), tone: "warn" }],
        );
    }
    return ui.facts(facts);
}

/** What a file says of itself. Some say so much that nothing else would be seen. */
const shortened = (text: string | undefined): string | undefined => text?.replace(/^(.{80}).+$/su, "$1…");
