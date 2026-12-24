// "Convert…": turns messages, mailboxes, contacts and calendars into kinds of files that other programs open.

import { type Call, type Item, type Showing, ui, type View } from "glint";
import { say } from "../words.ts";
import { type Failures, failuresOn } from "./batch.ts";
import { toOneFile, toSingleContacts, toTables } from "./convert-cards.ts";
import { toFiles, toMailbox } from "./convert-mail.ts";
import { isBox, MESSAGES } from "./find.ts";

/** What came of it: how many files, and what of them is shown to the person. */
export interface Made {
    readonly count: number;
    readonly last?: Item;
}

export type Conversion = (items: readonly Item[], showing: Showing, failures: Failures) => Promise<Made>;

interface Target {
    readonly label: string;
    /** What it is good for, and where it goes. */
    readonly about: string;
    /** Whether there is something to do for a file, or for one among others. */
    readonly fits: (item: Item, items: readonly Item[]) => boolean;
    readonly convert: Conversion;
}

const isMail = (item: Item): boolean => MESSAGES.includes(item.type) || isBox(item);
const isContacts = ({ type }: Item): boolean => type === "vcf";

const targets = (hasBoxes: boolean): Record<string, Target> => ({
    eml: {
        label: say("Single messages (EML)"),
        about: hasBoxes
            ? say("All mail programs open them. The messages of a mailbox go into a folder beside it")
            : say("All mail programs open them"),
        fits: (item) => isMail(item) && item.type !== "eml",
        convert: toFiles("eml"),
    },
    mbox: {
        label: say("One mailbox (MBOX)"),
        about: say("Thunderbird, Apple Mail and many others can import it. All messages go into one file"),
        fits: (item, items) => isMail(item) && !(isBox(item) && items.length === 1),
        convert: toMailbox,
    },
    html: {
        label: say("Pages for the browser (HTML)"),
        about: say("Each message becomes a page with its pictures in it. What is attached isn't there"),
        fits: isMail,
        convert: toFiles("html"),
    },
    text: {
        label: say("Plain texts (TXT)"),
        about: say("Each message becomes a text with its subject, people and date. What is attached isn't there"),
        fits: isMail,
        convert: toFiles("txt"),
    },
    table: {
        label: say("Table (CSV)"),
        about: say("Excel opens it. Each contact and each event has a row"),
        fits: (item) => isContacts(item) || item.type === "ics",
        convert: toTables,
    },
    single: {
        label: say("A file for each contact (VCF)"),
        about: say("They go into a folder beside the file that has them all"),
        fits: isContacts,
        convert: toSingleContacts,
    },
    one: {
        label: say("One file with all contacts (VCF)"),
        about: say("Phones and address books take all of them in at once"),
        fits: (item, items) => isContacts(item) && items.filter(isContacts).length > 1,
        convert: toOneFile,
    },
});

export function convert(call: Call): View {
    const { items, notify, reveal, close } = call;
    const all = Object.entries(targets(items.some(isBox))).filter(([, { fits }]) =>
        items.some((item) => fits(item, items)),
    );
    const failures: Failures = [];
    let [[chosen, target]] = all;

    async function start() {
        failures.length = 0;
        const fitting = items.filter((item) => target.fits(item, items));
        const { count, last } = await target.convert(fitting, call, failures);
        if (count > 0) notify(say("{n} files are written", { n: count }));
        if (last) await reveal(last);
        if (failures.length === 0) close();
    }

    return () => {
        const others = items.filter((item) => !target.fits(item, items)).length;
        return ui.page(
            say("Convert"),
            ui.choice(
                say("Into"),
                chosen,
                all.map(([value, { label }]) => ({ value, label })),
                {
                    id: "target",
                    change: (value) => void ([chosen, target] = all.find(([name]) => name === value) ?? all[0]),
                },
            ),
            ui.note(target.about),
            others > 0 && ui.note(say("{n} files stay as they are", { n: others })),
            failuresOn(failures),
            ui.button(say("Convert"), start, { main: true }),
        );
    };
}
