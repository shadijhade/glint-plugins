// What the person says of their printer, and what follows from it for a model: whether it fits, and how much plastic it
// takes.

import { format, store, ui, type Content, type Value } from "glint";
import { fitOf, lengthOf, plasticIn, weightOf, type Plastic, type Room } from "../check/printer.ts";
import type { Vector } from "../model/model.ts";
import { say } from "../words.ts";

/** A printer, and how it is used. */
export interface Printer extends Room {
    readonly plastic: Plastic;
    /** How much of the inside of a model is plastic, in percent. */
    readonly filling: number;
}

/** How large a model is, in millimeters. */
export interface Measures {
    readonly sides: Vector;
    readonly surface: number;
    readonly volume: number;
}

/** What is there the first time: a size that many printers have, and what most people print with. */
const FIRST: Printer = { width: 256, depth: 256, height: 256, plastic: "PLA", filling: 15 };

const KEY = "printer";

export const keptPrinter = async (): Promise<Printer> => ({ ...FIRST, ...(await store.get(KEY)) });

/**
 * The fields for a `printer`. What the person changes is there the next time. `change` gets that part, and says how the
 * printer is then: two fields can have been changed before the page is drawn again.
 */
export function printerFields(printer: Printer, change: (part: Partial<Printer>) => Printer): Content {
    const set = (part: Partial<Printer>) => store.set(KEY, change(part));
    const side = (label: string, name: keyof Room) => {
        const typed = (length: number | null) => (length === null ? undefined : set({ [name]: length }));
        return ui.number(label, printer[name], { min: 1, unit: say("mm"), change: typed });
    };
    const plastics = ["PLA", "PETG", "ABS", "ASA", "TPU", { value: "PA", label: say("Nylon") }] as const;
    return [
        side(say("Printer width"), "width"),
        side(say("Printer depth"), "depth"),
        side(say("Printer height"), "height"),
        ui.choice(say("Plastic"), printer.plastic, plastics, { change: (plastic) => set({ plastic }) }),
        ui.slider(say("Infill"), printer.filling, { step: 5, unit: "%", change: (filling) => set({ filling }) }),
    ];
}

/** Whether a model with these `sides` fits into a `printer`. */
export function fitText(sides: Vector, printer: Printer): Value {
    const fit = fitOf(sides, printer);
    if (fit === "standing") return say("Yes");
    if (fit === "lying") return say("On another side");
    // Rounded down, as it wouldn't fit otherwise.
    return { chip: say("Only at {n}%", { n: Math.max(Math.floor(fit * 100), 1) }), tone: "warn" };
}

/** How many grams of plastic all of these models take together, and how many meters of filament. */
export function plasticText(models: readonly Measures[], { plastic, filling }: Printer): string {
    const volume = models.reduce((sum, { surface, volume }) => sum + plasticIn(surface, volume, filling / 100), 0);
    const [grams, meters] = [weightOf(volume, plastic), lengthOf(volume)].map(roughly);
    return say("About {grams} g, {meters} m", { grams, meters });
}

/** A number that isn't sure: only small ones have a decimal. */
const roughly = (number: number): string => format.number(number, number < 10 ? 1 : 0);
