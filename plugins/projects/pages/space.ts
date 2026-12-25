// The page “Free up space”: what the tools of projects make again, and what of it goes to the Recycle Bin.

import { format, plan, ui, type Call, type Content, type Filled, type Showing } from "glint";
import { from } from "../paths.ts";
import { outermost } from "../projects.ts";
import { isGitThere } from "../repository.ts";
import { scan, type Found } from "../scan.ts";
import { measure, sizeOf, type Known, type Spare } from "../space.ts";
import { inTurns } from "../turns.ts";
import { say } from "../words.ts";

/** Where the page was opened from, when that isn't a menu. */
interface Before {
    /** Whether it was opened for one project, so that all of it is meant. */
    isForOne: boolean;
    back(): void;
    /** Hears how many bytes have gone of the project at a path. */
    freed(gone: { path: string; size: number }[]): Promise<void>;
}

/** How many projects are named in a note. */
const MOST_NAMED = 3;

export async function freeUp({ items, ...page }: Call): Promise<void> {
    const hasGit = await isGitThere();
    const left: Found[] = [];
    for (const root of outermost(items)) {
        const folder = root.name;
        const all = await scan(root, (n) => page.progress(say("{folder}: {n} files so far", { folder, n })));
        left.push(...all.filter(({ builds }) => builds.length));
    }
    const known: Known = { spares: [], unsure: [], isAll: true, hasGit };
    await inTurns(
        left,
        async (found) => {
            const { spares, unsure } = await measure(found, hasGit);
            known.spares.push(...spares);
            known.unsure.push(...unsure);
        },
        (count, { root, path }) => page.progress(count, left.length, from(root.path, path)),
    );
    showSpace(page, () => known);
}

export function showSpace(page: Showing, known: () => Known, before?: Before): void {
    let gone = 0;
    /** What the person ticked, or took the tick from. */
    const chosen = new Map<Spare, boolean>();
    const isTicked = (spare: Spare) => chosen.get(spare) ?? (before?.isForOne || spare.isOld);
    const recycle = async ({ picked }: Filled) => {
        const ticked: Spare[] = picked;
        const steps = ticked.flatMap((spare) =>
            spare.folders.map((folder) => ({ recycle: folder.item, spare, folder })),
        );
        const done = await plan(freeing(ticked), steps);
        for (const { spare, folder } of done) {
            spare.folders = spare.folders.filter((other) => other !== folder);
            gone += folder.size;
        }
        await before?.freed(done.map(({ spare: { path }, folder: { size } }) => ({ path, size })));
    };
    page.show(() => {
        const { unsure, isAll, hasGit, ...all } = known();
        const spares = all.spares.filter(({ folders }) => folders.length);
        const ticked = spares.filter(isTicked);
        const told = say("{size} is in the Recycle Bin. It is free once you empty that", { size: format.size(gone) });
        return ui.page(
            say("Free up space"),
            gone > 0 && ui.note(told, "good"),
            aboutUnsure(unsure, hasGit),
            spares.length > 0 && [
                say("Builds, packages and caches, which the tools of a project make again when they need them."),
                !before?.isForOne && say("At first, those are ticked that nobody has touched for a month."),
                // A table with the same id drops the tick of a row that has changed, unless others are to be ticked now.
                // After some of the folders have gone, that is every row which still has some.
                table(`gone ${gone}`, spares, ticked, chosen),
            ],
            isAll && !spares.length && say("There is nothing here that the tools of a project could make again."),
            before && ui.button(say("Back"), before.back, { icon: "arrow-left", keys: "Escape" }),
            spares.length > 0 &&
                ui.button(freeing(ticked), recycle, { main: true, off: !ticked.length, icon: "recycle" }),
        );
    });
}

/** What it is called to have these in the Recycle Bin. */
function freeing(spares: Spare[]): string {
    return say("Move {size} to the Recycle Bin", { size: format.size(sizeOf(spares)) });
}

function table(id: string, spares: Spare[], ticked: Spare[], chosen: Map<Spare, boolean>): Content {
    // The same name can be in two folders.
    const isOne = new Set(spares.map(({ root }) => root.path)).size === 1;
    const change = (now: Spare[]) => {
        const picked = new Set(now);
        for (const spare of spares) chosen.set(spare, picked.has(spare));
    };
    return ui.table(
        [
            { title: say("Project"), value: ({ root, path }) => (isOne ? from(root.path, path) : path) },
            { title: say("Folders"), value: namesIn },
            { title: say("Made by"), value: "by" },
            { title: say("Last changed"), value: "changed", kind: "date" },
            { title: say("Size"), value: (spare) => sizeOf([spare]), kind: "size" },
        ],
        spares.toSorted((one, other) => sizeOf([other]) - sizeOf([one])),
        { id, pick: "many", picked: ticked, change, item: ({ path }) => ({ path, isFolder: true }) },
    );
}

/** What the folders are called, each name once. */
function namesIn({ folders }: Spare): string {
    return [...new Set(folders.map(({ item }) => item.name))].sort().join(", ");
}

/** Why something is missing on the page, if it is. */
function aboutUnsure(unsure: string[], hasGit: boolean): Content {
    if (!unsure.length) return undefined;
    if (!hasGit) {
        const why = say("Git isn't on this PC. Only Git can tell what to keep of a repository, so those are left out");
        return ui.note(why, "warn");
    }
    // On a disk from another PC, Git trusts none of them.
    const paths = [...unsure.slice(0, MOST_NAMED), ...(unsure.length > MOST_NAMED ? ["…"] : [])].join(", ");
    const why = say("Git can't read these projects, so they are left out. “git status” there says why: {paths}", {
        paths,
    });
    return ui.note(why, "warn");
}
