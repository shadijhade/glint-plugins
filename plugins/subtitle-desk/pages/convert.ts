// The page of "Convert subtitles…": many files into one format.

import { type Call, isForPerson, type Item, type Page, ui } from "glint";
import type { Format } from "../subtitles/cue.ts";
import { openSubtitles, textOf, USUAL } from "../subtitles/file.ts";
import { converted, FORMATS } from "../subtitles/formats.ts";
import { say } from "../words.ts";
import { lettersField } from "./letters.ts";

export function convert({ items, progress, show }: Call): () => Page {
    let to: Format = items.every(({ type }) => type === "srt") ? "vtt" : "srt";
    let letters = USUAL;
    let failed: [file: Item, why: string][] = [];
    /** What is written already, for each format. After a stop, only the rest is converted. */
    const written: Record<Format, Set<Item>> = { srt: new Set(), vtt: new Set(), ass: new Set() };

    const others = () => items.filter(({ type }) => type !== to);
    const left = () => others().filter((item) => !written[to].has(item));

    async function write() {
        failed = [];
        const files = left();
        for (const [done, item] of files.entries()) {
            await progress(done, files.length, item.name);
            try {
                const { subtitles } = await openSubtitles(item, letters);
                if (subtitles.cues.length === 0) throw new Error(say("There are no subtitles in it"));
                const text = textOf(converted(subtitles, to), { newline: "\r\n", isMarked: false });
                await item.beside(`${item.stem}.${to}`).write(text);
                written[to].add(item);
            } catch (error) {
                if (!isForPerson(error)) throw error;
                failed.push([item, error.message]);
            }
            show();
        }
    }

    return () => {
        const same = items.length - others().length;
        const n = left().length;
        return ui.page(
            say("Convert subtitles"),
            ui.choice(say("Convert into"), to, FORMATS, {
                id: "to",
                hint: say("Only bold, italic and underlined go along. Places, colors and names of speakers are lost"),
                change: (value) => void ([to, failed] = [value, []]),
            }),
            lettersField(letters, say("For files that aren't in UTF-8"), (value) => void (letters = value)),
            same > 0 && ui.note(say("{n} files have this format already", { n: same })),
            written[to].size > 0 && ui.note(say("{n} files are written", { n: written[to].size }), "good"),
            failed.length > 0 && ui.table([say("File"), say("Not converted because")], failed, { id: "failed" }),
            ui.button(say("Convert {n} files", { n }), write, { main: true, icon: "file-output", off: n === 0 }),
        );
    };
}
