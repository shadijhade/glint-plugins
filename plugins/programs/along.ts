// The list "Take along": saves what is on this PC as a file, and installs what is in such a file.

import { folders, isForPerson, ui, type Content } from "glint";
import { installButton, markOf, sourceOf } from "./alike.ts";
import type { Desk } from "./desk.ts";
import { readLists, saveLists } from "./lists.ts";
import { menuOf } from "./menu.ts";
import type { Program } from "./program.ts";
import { exported } from "./scoop.ts";
import { say } from "./words.ts";
import { addingBucket, installing, type Step } from "./work.ts";

export function along(desk: Desk): () => Content {
    const { stock } = desk;
    /** What came of the last thing that was done here. */
    let note = "";
    /** The programs of the lists that were opened, and those of them that are ticked. */
    let programs: Program[] = [];
    let ticked: Program[] = [];
    let buckets = new Map<string, string>();

    async function save() {
        const folder = await folders.pick(say("Where to save the list"));
        if (!folder) return;
        await desk.progress(say("Writing the list"));
        const saved = await saveLists(folder, { winget: !stock.winget.isMissing, scoop: !stock.scoop.isMissing });
        note = saved.map((item) => say("“{file}” is in “{folder}”", { file: item, folder })).join("\n");
    }

    async function open() {
        const folder = await folders.pick(say("The folder with the list"));
        if (!folder) return;
        const listed = await readLists(folder);
        if (listed.programs.length === 0)
            throw new Error(say("There is no list of programs in “{folder}”", { folder }));
        ({ programs, buckets } = listed);
        ticked = programs.filter((program) => !stock.here(program) && !stock[program.manager].isMissing);
        note = "";
    }

    async function install(wanted: Program[]) {
        desk.start([...(await missingBuckets(wanted)), ...wanted.map(installing)]);
    }

    /** What adds the buckets of `wanted` that Scoop doesn't have here. */
    async function missingBuckets(wanted: Program[]): Promise<Step[]> {
        const needed = new Set(wanted.filter(({ manager }) => manager === "scoop").map(({ source }) => source));
        if (needed.size === 0) return [];
        const has = await exported().catch((error) => {
            // The programs of a Scoop that is broken or isn't here fail by themselves. Those of winget are installed.
            if (!isForPerson(error)) throw error;
        });
        if (!has) return [];
        for (const { Name } of has.buckets ?? []) needed.delete(Name);
        return [...needed].flatMap((name) => {
            const address = buckets.get(name);
            return address === undefined ? [] : addingBucket(name, address);
        });
    }

    const wanted = () => ticked.filter((program) => !stock.here(program));

    return () => [
        ui.text(say("Save the list of your programs, take it to another PC, and install them there from this page.")),
        ui.button(say("Save the list…"), save, { off: stock.winget.isMissing && stock.scoop.isMissing, icon: "save" }),
        ui.button(say("Open a list…"), open, { icon: "folder-open" }),
        note && ui.note(note, "good"),
        programs.length > 0 && [
            programs.some(({ manager }) => manager === "scoop") &&
                stock.scoop.isMissing &&
                ui.note(say("Some of them are from Scoop, which isn't on this PC. Get it at scoop.sh first"), "warn"),
            ui.table<Program>(
                [
                    { title: say("Program"), value: (program) => stock.here(program)?.name ?? program.name },
                    { title: say("From"), value: sourceOf },
                    { title: "", value: (program) => markOf(stock, program) },
                ],
                programs,
                {
                    pick: "many",
                    picked: ticked,
                    change: (picked) => void (ticked = picked),
                    menu: menuOf(desk, (program) => install([program])),
                },
            ),
            installButton(wanted().length, () => install(wanted())),
        ],
    ];
}
