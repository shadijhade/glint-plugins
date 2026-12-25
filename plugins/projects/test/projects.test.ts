// Tests the place “Projects”: what it knows of each project, and what the person sees of that.

import assert from "node:assert/strict";
import { test } from "node:test";
import { cells, columnsOf, ON_MAIN, ROOT, start } from "./start.ts";

const CHANGED = "1 .M N... 100644 100644 100644 bab081fd bab081fd a.txt";

/** Five projects, of which only "done" is on a server as it is. */
const five = {
    files: { "alone\\go.mod": "", "copied\\go.mod": "", "done\\go.mod": "", "edited\\go.mod": "", "later\\go.mod": "" },
    repositories: {
        // Git says that none of these are on a server, as it knows none.
        alone: { settings: [], ahead: 9 },
        done: {},
        edited: { status: [...ON_MAIN, CHANGED] },
        later: { ahead: 2 },
    },
};

const names = (rows: unknown[][]) => rows.map(([name]) => name).toSorted();

test("before a folder is picked, the page asks for one", async () => {
    const glint = await start({ ...five, picked: [], picks: [null, ROOT] });
    const page = await glint.place("Projects");
    assert.deepEqual(page.buttons, ["Add a folder…"]);
    // Somebody can close the dialog, too.
    await page.press("Add a folder…");
    assert.deepEqual([page.rows, page.buttons], [[], ["Add a folder…"]]);
    await page.press("Add a folder…");
    assert.equal(page.rows.length, 5);
});

test("a project says what isn't committed, pushed or pulled yet", async () => {
    const status = [
        ...ON_MAIN,
        "# branch.upstream origin/main",
        "# branch.ab +1 -4",
        "# stash 2",
        CHANGED,
        "? new.txt",
    ];
    const glint = await start({
        files: { "shop\\go.mod": "" },
        // Two of the commits are on another branch.
        repositories: { shop: { status, ahead: 3 } },
    });
    const page = await glint.place("Projects");
    assert.deepEqual(cells(page, "Project", "Branch", "Changes", "Stashes", "To push", "To pull"), [
        ["shop", "main", 2, 2, 3, 4],
    ]);
});

test("where there is nothing to do, nothing stands", async () => {
    const page = await (await start({ files: {}, repositories: { shop: {} } })).place("Projects");
    assert.deepEqual(cells(page, "Changes", "To push", "Can be freed"), [[null, null, null]]);
    assert.deepEqual(
        columnsOf(page).filter((title) => ["Stashes", "To pull"].includes(title)),
        [],
    );
    assert.deepEqual(page.texts, []);
});

test("the work that no server has is counted, and can be shown alone", async () => {
    const page = await (await start(five)).place("Projects");
    assert.deepEqual(page.texts, ["4 of 5 projects have work that isn't on a server yet."]);
    const shown = async (need: string) => {
        await page.fill("need", need);
        return names(cells(page, "Project"));
    };
    assert.deepEqual(await shown("changes"), ["edited"]);
    assert.deepEqual(await shown("commits"), ["later"]);
    assert.deepEqual(await shown("server"), ["alone", "copied"]);
    assert.equal((await shown("all")).length, 5);
});

test("what was put away with git stash isn't committed either", async () => {
    const repositories = { shop: { status: [...ON_MAIN, "# stash 1"] } };
    const page = await (await start({ files: {}, repositories })).place("Projects");
    await page.fill("need", "changes");
    assert.deepEqual(cells(page, "Project", "Stashes"), [["shop", 1]]);
});

test("a project says when it isn't in Git, has no server or no branch", async () => {
    const detached = ["# branch.oid 096eb9ea", "# branch.head (detached)"];
    const repositories = { ...five.repositories, done: { status: detached } };
    const page = await (await start({ ...five, repositories })).place("Projects");
    const told = new Map(cells(page, "Project", "Branch", "To push").map(([name, ...cells]) => [name, cells]));
    assert.deepEqual(told.get("copied"), [{ chip: "not in Git", tone: "bad" }, null]);
    assert.deepEqual(told.get("alone"), ["main", { chip: "no server", tone: "bad" }]);
    assert.deepEqual(told.get("done"), [{ chip: "no branch", tone: "warn" }, null]);
});

test("the words of a name can be those of the folders around it, in any order", async () => {
    const files = { "Acme\\shop-api\\go.mod": "", "Acme\\site\\go.mod": "", "Best\\api\\go.mod": "" };
    const page = await (await start({ files })).place("Projects");
    await page.fill("name", "API  acme");
    assert.deepEqual(cells(page, "Project"), [["Acme\\shop-api"]]);
    await page.fill("name", "nothing");
    assert.equal(page.texts.at(-1), "None of your projects is like this.");
});

test("the project that somebody worked on last comes first, whatever its tools have written since", async () => {
    const day = (number: number) => Date.UTC(2026, 5, number);
    const glint = await start({
        files: {
            "older\\Cargo.toml": { data: "", modified: day(1) },
            "older\\src\\main.rs": { data: "", modified: day(3) },
            "older\\target\\app.exe": { data: "", modified: day(9) },
            "older\\.idea\\workspace.xml": { data: "", modified: day(9) },
            "newer\\go.mod": { data: "", modified: day(4) },
        },
    });
    const page = await glint.place("Projects");
    assert.deepEqual(cells(page, "Project", "Last worked on"), [
        ["newer", day(4)],
        ["older", day(3)],
    ]);
});

test("a double click opens the project's folder", async () => {
    const glint = await start({ files: { "größe (2)\\مشروع\\go.mod": "" } });
    await (await glint.place("Projects")).open(0);
    assert.deepEqual(glint.opened, [`${ROOT}\\größe (2)\\مشروع`]);
});

test("what was found is kept, and what isn't there any more is forgotten", async () => {
    const before = [
        { path: `${ROOT}\\gone`, kinds: ["Go"], worked: 1 },
        { path: `${ROOT}\\shop`, kinds: ["Node"], worked: 1, git: "none", space: 5 },
    ];
    const stored = { projects: { [ROOT]: before, "D:\\Taken back": before } };
    const glint = await start({ files: { "shop\\go.mod": "abc" }, repositories: { shop: { ahead: 1 } }, stored });
    const page = await glint.place("Projects");
    assert.deepEqual(cells(page, "Project", "Kind"), [["shop", "Go"]]);
    const git = { branch: "main", changes: 0, stashes: 0, toPull: 0, hasServer: true, toPush: 1 };
    const worked = Date.UTC(2026, 0, 1);
    assert.deepEqual(glint.stored.get("projects"), {
        [ROOT]: [{ path: `${ROOT}\\shop`, kinds: ["Go"], worked, git, space: 0 }],
    });
});

test("whoever leaves the page early loses nothing of what was known", async () => {
    const known = { git: { branch: "main", changes: 3, stashes: 0, toPull: 0, hasServer: true, toPush: 0 }, space: 5 };
    const path = `${ROOT}\\shop`;
    const stored = { projects: { [ROOT]: [{ path, kinds: ["Node"], worked: 1, ...known }] } };
    const git = (args: string[]) => {
        if (args.includes("status")) throw new Error("The page was closed");
        return "";
    };
    const glint = await start({ files: { "shop\\go.mod": "" }, repositories: { shop: {} }, stored, programs: { git } });
    await assert.rejects(glint.place("Projects"), /The page was closed/);
    const now = { path, kinds: ["Go"], worked: Date.UTC(2026, 0, 1), ...known };
    assert.deepEqual(glint.stored.get("projects"), { [ROOT]: [now] });
});

test("a project isn't said to be in no Git when the repository begins above the picked folder", async () => {
    const files = { "all\\apps\\shop\\go.mod": "" };
    const glint = await start({ files, repositories: { all: {} }, picked: [`${ROOT}\\all\\apps`] });
    assert.deepEqual(cells(await glint.place("Projects"), "Project", "Branch"), [["shop", null]]);
});

test("“Look again” has what has changed since", async () => {
    const shop = { ahead: 1 };
    const page = await (await start({ files: {}, repositories: { shop } })).place("Projects");
    assert.deepEqual(cells(page, "To push"), [[1]]);
    shop.ahead = 0;
    await page.press("Look again");
    assert.deepEqual(cells(page, "To push"), [[null]]);
});

test("folders are added and taken off the list, and their projects with them", async () => {
    const files = { "shop\\go.mod": "", "D:\\Clients\\acme\\go.mod": "", "D:\\Clients\\best\\go.mod": "" };
    const glint = await start({ files, picks: ["D:\\Clients"] });
    const page = await glint.place("Projects");
    await page.press("Folders…");
    await page.press("Add a folder…");
    assert.deepEqual(names(cells(page, "Project")), ["acme", "best", "shop"]);
    const { groups } = page.blocks.find(({ table }) => table).table;
    assert.deepEqual(groups, [
        [0, ROOT],
        [1, "D:\\Clients"],
    ]);
    await page.press("Folders…");
    assert.deepEqual(page.rows, [
        [ROOT, 1],
        ["D:\\Clients", 2],
    ]);
    await page.tick(0);
    await page.press("Remove from the list");
    assert.deepEqual(names(cells(page, "Project")), ["acme", "best"]);
    assert.deepEqual(Object.keys(Object(glint.stored.get("projects"))), ["D:\\Clients"]);
});

test("a folder that is ticked right before the button is pressed goes, too", async () => {
    const files = { "D:\\Clients\\acme\\go.mod": "" };
    const glint = await start({ files, picked: [ROOT, "D:\\Clients"] });
    const page = await glint.place("Projects");
    await page.press("Folders…");
    await page.tick(0);
    const ticking = page.tick(1);
    // Glint does that when a button is pressed meanwhile.
    page.stop();
    await page.press("Remove from the list");
    await ticking;
    assert.deepEqual(glint.stored.get("projects"), {});
});

test("the menu of a folder takes that one off the list, or all that are ticked with it", async () => {
    const files = { "D:\\Clients\\acme\\go.mod": "", "E:\\Own\\best\\go.mod": "" };
    const glint = await start({ files, picked: [ROOT, "D:\\Clients", "E:\\Own"] });
    const page = await glint.place("Projects");
    const takeOff = async (ticked: number[], row: number) => {
        await page.press("Folders…");
        await page.tick(...ticked);
        await page.choose("Remove from the list", row);
    };
    await takeOff([0], 1);
    assert.deepEqual(names(cells(page, "Project")), ["best"]);
    await page.press("Folders…");
    assert.deepEqual(page.rows, [
        [ROOT, 0],
        ["E:\\Own", 1],
    ]);
    await page.press("Back");
    await takeOff([0, 1], 1);
    assert.deepEqual(glint.stored.get("projects"), {});
});

test("a folder in another one of the list is looked through once", async () => {
    const files = { "shop\\go.mod": "", "Acme\\api\\go.mod": "" };
    const page = await (await start({ files, picked: [`${ROOT}\\Acme\\api`, ROOT] })).place("Projects");
    assert.deepEqual(names(cells(page, "Project")), ["Acme\\api", "shop"]);
    await page.press("Folders…");
    assert.deepEqual(page.rows, [
        [`${ROOT}\\Acme\\api`, 1],
        [ROOT, 2],
    ]);
});

test("without Git, the projects are there, and the page says what is missing", async () => {
    const page = await (await start({ ...five, programs: {} })).place("Projects");
    assert.equal(page.rows.length, 5);
    assert.deepEqual(page.texts, ["Git isn't on this PC, so nothing is known of commits. Get it from git-scm.com"]);
});

test("a repository that Git refuses to read doesn't pass for one that is on a server", async () => {
    const refusal = "fatal: detected dubious ownership in repository at 'D:/Code/shop'\n";
    const page = await (await start({ files: {}, repositories: { shop: { refusal } } })).place("Projects");
    assert.deepEqual(cells(page, "Branch"), [[{ chip: "Git can't read it", tone: "warn" }]]);
    assert.match(page.texts[0], /^Git can't read some of these projects\./);
});

test("a folder without projects says so", async () => {
    const page = await (await start({ files: { "notes\\list.txt": "" } })).place("Projects");
    assert.deepEqual(page.texts, ["There are no projects in these folders."]);
});
