// The field that says which letters an old file has.

import { type Block, ui } from "glint";
import { say } from "../words.ts";

export function lettersField(value: string, hint: string, change: (letters: string) => unknown): Block {
    const of = [
        { value: "windows-1252", label: say("Western Europe") },
        { value: "windows-1250", label: say("Central Europe") },
        { value: "windows-1251", label: say("Cyrillic") },
        { value: "windows-1253", label: say("Greek") },
        { value: "windows-1254", label: say("Turkish") },
        { value: "windows-1255", label: say("Hebrew") },
        { value: "windows-1256", label: say("Arabic") },
    ];
    return ui.choice(say("Letters of the old file"), value, of, { id: "letters", hint, change });
}
