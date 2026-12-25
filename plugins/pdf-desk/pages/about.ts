// "Title and author…": what PDFs say of themselves, to be changed or taken out.

import { ui, type Call, type Content, type View } from "glint";
import { aboutOf, changeAbout, dropAbout, type About, type Words } from "../pdf/about.ts";
import { allOf, documentOf } from "../pdf/document.ts";
import { signedFields } from "../pdf/fields.ts";
import type { Pdf } from "../pdf/file.ts";
import { say } from "../words.ts";
import { openAll, writeDraft } from "./files.ts";

export async function about({ items, progress, notify }: Call): Promise<View> {
    const { pdfs, notes } = await openAll(items, progress);
    const known = new Map(await Promise.all(pdfs.map(async (pdf) => [pdf, await aboutOf(pdf)] as const)));
    const [first] = known.values();
    const signed = (await Promise.all(pdfs.map(signedFields))).some((fields) => fields.length);
    // What a file loses when it is written anew, it should lose only in a copy.
    const losesSomething = signed || pdfs.some((pdf) => pdf.isLocked || pdf.isBroken);
    const typed = new Map<keyof Words, string>();
    let takesOut = false;
    let left = pdfs;

    /** Whether a file would say something else than it does already, in one of the two places where that stands. */
    const isNew = (pdf: Pdf) => {
        const said = known.get(pdf);
        return takesOut || [...typed].some(([what, text]) => said?.isMixed || text !== said?.[what]);
    };

    async function save(isCopy: boolean) {
        // Beside copies of the others, there is also one of a file that says all of this already.
        const wanted = isCopy && pdfs.some(isNew) ? left : left.filter(isNew);
        const count = wanted.length;
        if (!count) return;
        for (const [done, pdf] of wanted.entries()) {
            const { item } = pdf;
            const draft = await documentOf(allOf(pdf));
            if (takesOut) await dropAbout(draft);
            else await changeAbout(draft, typed, new Date());
            const to = isCopy ? item.beside(item.name) : { write: item.replace.bind(item) };
            await writeDraft(draft, to, [item], () => progress(done, count, item.name));
            // If the next one fails and the person tries again, this one is done.
            left = left.filter((other) => other !== pdf);
        }
        notify(isCopy ? say("{n} copies are written", { n: count }) : say("{n} files are changed", { n: count }));
    }

    const isOne = pdfs.length === 1;
    const field = (what: keyof Words, label: string, hint?: string) =>
        ui.input(label, typed.get(what) ?? (isOne ? first[what] : ""), {
            hint,
            off: takesOut,
            placeholder: isOne ? undefined : say("Stays as it is"),
            change: (text) => change(what, text.trim()),
        });

    function change(what: keyof Words, text: string) {
        if (isOne || text) typed.set(what, text);
        else typed.delete(what);
    }

    return () => {
        return ui.page(
            say("Title and author"),
            notes,
            !isOne && tableOf(known),
            field("title", say("Title")),
            field("author", say("Author"), say("Separate several with a semicolon")),
            field("subject", say("Subject")),
            field("keywords", say("Keywords")),
            isOne && factsOf(pdfs[0], first),
            ui.switch(say("Take all of this out"), takesOut, {
                hint: say("Also which program made it and when, and what its pictures say of themselves"),
                change: (to) => void (takesOut = to),
            }),
            ui.button(say("Save a copy"), () => save(true), {
                main: losesSomething,
                closes: true,
                off: !pdfs.some(isNew),
            }),
            ui.button(isOne ? say("Change the file") : say("Change the files"), () => save(false), {
                main: !losesSomething,
                closes: true,
                off: losesSomething || !left.some(isNew),
            }),
        );
    };
}

function factsOf(pdf: Pdf, { program, maker, created, changed }: About): Content {
    return ui.facts([
        [say("Written with"), program || null],
        [say("PDF made by"), maker || null],
        [say("Created"), created],
        [say("Changed"), changed],
        [say("Pages"), pdf.pages.length],
    ]);
}

const tableOf = (known: ReadonlyMap<Pdf, About>): Content =>
    ui.table<[Pdf, About]>(
        [
            { title: say("File"), value: ([{ item }]) => item },
            { title: say("Title"), value: ([, { title }]) => title },
            { title: say("Author"), value: ([, { author }]) => author },
            { title: say("Created"), value: ([, { created }]) => created, kind: "date" },
        ],
        known,
    );
