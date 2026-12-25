// What the new files are called: a pattern such as "{name} small", filled in for each picture.

import { ui, type Block } from "glint";
import { say } from "../words.ts";

/** What a pattern can be filled in with. */
export interface About {
    name: string;
    /** Which of the pictures it is, from 1 on, and how many there are. */
    number: number;
    of: number;
    width: number;
    height: number;
}

/** The name that a picture gets by a `pattern`, without its type. */
export function named(pattern: string, { name, number, of, width, height }: About): string {
    const values: Record<string, string> = {
        name,
        // With zeros before it, so that the files stand in their order.
        number: String(number).padStart(String(of).length, "0"),
        width: String(width),
        height: String(height),
    };
    return pattern.trim().replace(/\{(\w+)\}/g, (whole, key) => (Object.hasOwn(values, key) ? values[key] : whole));
}

/** What is wrong with a `pattern`, if no file can be called so. */
export function faultIn(pattern: string): string | undefined {
    if (pattern.trim() === "") return say("The new pictures need a name");
    const [sign] = /[\\/:*?"<>|]/.exec(pattern) ?? [];
    return sign && say("The name of a file can't have {sign} in it", { sign });
}

/** The field for a `pattern`, and what is called when the person changes it. */
export function namesField(pattern: string, change: (pattern: string) => unknown): Block {
    const hint = say("{name} stands for the old name. {number}, {width} and {height} work, too");
    return ui.input(say("New names"), pattern, { id: "names", hint: faultIn(pattern) ?? hint, change });
}
