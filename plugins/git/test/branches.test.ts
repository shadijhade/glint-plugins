// Tests “Branches…”. What Git says of the branches is what Git 2.56 wrote in a repository that was made for this.

import assert from "node:assert/strict";
import { test } from "node:test";
import { type Written } from "glint/test";
import { answering, ended, inRepository, ROOT, start, type Git } from "./start.ts";

const BRANCHES = "Branches…";
const DAY = 86_400;
const START = 1_790_000_000;

/** A line for each branch: its whole name, the short one, whether it is current, what it leads to, and so on. */
const refs = [
    ["refs/heads/fix/größe", "fix/größe", " ", "", "origin/fix/größe", "ahead 1", "6b4acf3a", "More of it", "Ada", 3],
    ["refs/remotes/origin/fix/größe", "origin/fix/größe", " ", "", "", "", "be0b170b", "A fix", "Ada", 2],
    ["refs/heads/main", "main", "*", "", "origin/main", "ahead 2, behind 1", "096eb9ea", "Mine again", "Ada", 1],
    ["refs/heads/merged", "merged", " ", "", "", "", "b3def834", "Mine", "Ada", 1],
    ["refs/heads/old", "old", " ", "", "origin/old", "gone", "0f2e9a0f", "Begin", "Ada", 0],
    [
        "refs/remotes/origin/HEAD",
        "origin",
        " ",
        "refs/remotes/origin/main",
        "",
        "",
        "947131f5",
        "Theirs",
        "Bob O'Neil",
        1,
    ],
    ["refs/remotes/origin/main", "origin/main", " ", "", "", "", "947131f5", "Theirs", "Bob O'Neil", 1],
    ["refs/remotes/origin/idea", "origin/idea", " ", "", "", "", "59800ece", "An idea", "Bob O'Neil", 0],
].map((fields) => `${fields.with(-1, START + Number(fields.at(-1)) * DAY).join("\0")}\n`);

const head = ["# branch.oid 096eb9ea", "# branch.head main", "# branch.upstream origin/main"];

/** Git with those branches. What it is to do is kept in `run`, and answered by `does`. */
function startGit(does: (command: string) => Written, status = ended(...head, "# branch.ab +2 -1")) {
    const run: string[] = [];
    const doing: Git = (args) => {
        const command = args.filter((arg) => arg !== "aloud").join(" ");
        run.push(command);
        return does(command);
    };
    const git = answering({
        "rev-parse": inRepository,
        status,
        "for-each-ref": (args) => (args.includes("--merged=HEAD") ? "main\nmerged\nold\n" : refs.join("")),
        remote: "origin\n",
        "cat-file": (_, { input = "" }) => input.replaceAll("\n", " missing\n"),
        ...{ aloud: doing, switch: doing, branch: doing, merge: doing },
        log: ended("6b4acf3a", "Ada", String(START), "More of it\n"),
    });
    return { run, glint: start(git) };
}

test("the branches here come first, with what is to push and to pull, and then those that only a server has", async () => {
    const page = await (await startGit(() => "").glint).run(BRANCHES, ROOT);
    const merged = { chip: "merged" };
    assert.deepEqual(
        page.rows.map((row) => row.slice(0, 4)),
        [
            ["fix/größe", null, "1 to push", "More of it"],
            ["main", { chip: "current", tone: "good" }, "2 to push, 1 to pull", "Mine again"],
            ["merged", merged, "not there", "Mine"],
            ["old", merged, "not there any more", "Begin"],
            ["origin/idea", null, "", "An idea"],
        ],
    );
    const [{ table }] = page.blocks;
    assert.deepEqual(table.groups, [
        [0, "On this PC"],
        [4, "Only on the server"],
    ]);
});

test("the person can switch to a branch, also to one that only a server has", async () => {
    const { run, glint } = startGit(() => "");
    const page = await (await glint).run(BRANCHES, ROOT);
    assert.ok(!page.buttons.includes("Switch to it"));
    await page.tick(0);
    await page.press("Switch to it");
    await page.tick(4);
    await page.press("Switch to it");
    assert.deepEqual(run, ["switch --progress fix/größe", "switch --progress --track refs/remotes/origin/idea"]);
    // The name of the branch that is current now comes from Git.
    assert.equal(page.texts[0], "The folder has the files of “main” now");
});

test("a right click on a branch switches to it or deletes it, whichever is ticked", async () => {
    const { run, glint } = startGit(() => "");
    const page = await (await glint).run(BRANCHES, ROOT);
    assert.deepEqual(
        page.rows.map((_, row) => page.menu(row)),
        [["Switch to it", "Delete"], [], ["Switch to it", "Delete"], ["Switch to it", "Delete"], ["Switch to it"]],
    );
    await page.tick(0);
    await page.choose("Switch to it", 4);
    await page.choose("Delete", 2);
    assert.deepEqual(run, ["switch --progress --track refs/remotes/origin/idea", "branch -d -- merged"]);
    assert.deepEqual(page.ticked, { table: [0] });
    assert.equal(page.texts[0], "“merged” is deleted. Its last commit was b3def83");
});

test("a branch called like a tag goes by its own name, and a new one begins there and not at the tag", async () => {
    const run: string[] = [];
    const doing: Git = (args) => void run.push(args.filter((arg) => arg !== "aloud").join(" "));
    // Git 2.56 gives it this short name, and “git switch heads/v1” says that this is no branch.
    const line = ["refs/heads/v1", "heads/v1", " ", "", "", "", "6b4acf3a", "Two", "Ada", START].join("\0");
    const git = answering({
        "rev-parse": inRepository,
        status: ended(...head),
        "for-each-ref": (args) => (args.includes("--merged=HEAD") ? "heads/v1\n" : `${line}\n`),
        remote: "",
        "cat-file": (_, { input = "" }) => input.replaceAll("\n", " missing\n"),
        ...{ aloud: doing, switch: doing, branch: doing },
    });
    const page = await (await start(git)).run(BRANCHES, ROOT);
    assert.deepEqual(page.rows[0].slice(0, 2), ["v1", { chip: "merged" }]);
    await page.tick(0);
    await page.press("Switch to it");
    await page.press("New branch…");
    await page.fill("Name", "v2");
    await page.fill("Begins at", "refs/heads/v1");
    await page.press("Make it and switch to it");
    await page.tick(0);
    await page.press("Delete");
    assert.deepEqual(run, ["switch --progress v1", "switch --no-track -c v2 refs/heads/v1", "branch -d -- v1"]);
});

test("a server can have a name that looks like one of Git's options", async () => {
    const run: string[] = [];
    // Git 2.56 makes a server called “-f”.
    const line = ["refs/remotes/-f/idea", "-f/idea", " ", "", "", "", "59800ece", "An idea", "Ada", START].join("\0");
    const git = answering({
        "rev-parse": inRepository,
        status: ended("# branch.oid 096eb9ea", "# branch.head main"),
        "for-each-ref": (args) => (args.includes("--merged=HEAD") ? "" : `${line}\n`),
        remote: "-f\n",
        "cat-file": (_, { input = "" }) => input.replaceAll("\n", " missing\n"),
        aloud: (args) => void run.push(args.slice(1).join(" ")),
    });
    const page = await (await start(git)).run(BRANCHES, ROOT);
    await page.tick(0);
    await page.press("Switch to it");
    await page.press("Push");
    assert.deepEqual(run, [
        "switch --progress --track refs/remotes/-f/idea",
        "push --progress --set-upstream -- -f HEAD",
    ]);
});

test("when Git refuses something, the page has what it said", async () => {
    const said =
        "error: Your local changes to the following files would be overwritten by checkout:\n\ta.txt\nAborting";
    const { glint } = startGit((command) =>
        command.startsWith("switch") ? { text: `${said}\n`, code: 1 } : { errors: "error: no\n", code: 1 },
    );
    const page = await (await glint).run(BRANCHES, ROOT);
    await page.tick(0);
    await page.press("Switch to it");
    assert.deepEqual(page.texts, ["Git didn't switch", `\`\`\`\n${said}\n\`\`\``]);
    await page.press("Delete");
    assert.deepEqual(page.texts, ["The branch is still there", "```\nerror: no\n```"]);
});

test("a branch is deleted only as Git allows it, and the page says where it was", async () => {
    const { run, glint } = startGit(() => "");
    const page = await (await glint).run(BRANCHES, ROOT);
    await page.tick(1);
    assert.ok(!page.buttons.includes("Delete"), "the current one can't be deleted");
    await page.tick(2);
    await page.press("Delete");
    assert.deepEqual(run, ["branch -d -- merged"]);
    assert.equal(page.texts[0], "“merged” is deleted. Its last commit was b3def83");
});

test("a button is for the branch that is ticked, also when that was only just before", async () => {
    const { run, glint } = startGit(() => "");
    const page = await (await glint).run(BRANCHES, ROOT);
    await page.tick(2);
    const ticking = page.tick(3);
    // Glint does that when a button is pressed meanwhile.
    page.stop();
    await page.press("Delete");
    await ticking;
    assert.deepEqual(run, ["branch -d -- old"]);
    assert.deepEqual(page.ticked, { table: [3] });
});

test("a new branch begins at the current one or at the one that is picked", async () => {
    const { run, glint } = startGit(() => "");
    const page = await (await glint).run(BRANCHES, ROOT);
    await page.tick(4);
    await page.press("New branch…");
    await page.fill("Name", "my idea");
    await page.fill("Begins at", "refs/remotes/origin/idea");
    await page.press("Make it and switch to it");
    assert.deepEqual(run, ["switch --no-track -c my idea refs/remotes/origin/idea"]);
    assert.deepEqual([page.title, page.texts[0]], ["Branches", "“my idea” is there, and what you commit goes into it"]);
});

test("a new branch can be made before the first commit, too", async () => {
    // Git 2.56 refuses to begin a branch at “HEAD” then.
    const { run, glint } = startGit(
        (command) => (command.endsWith("HEAD") ? { errors: "fatal: invalid reference: HEAD\n", code: 128 } : ""),
        ended("# branch.oid (initial)", "# branch.head main"),
    );
    const page = await (await glint).run(BRANCHES, ROOT);
    await page.press("New branch…");
    await page.fill("Name", "idea");
    await page.press("Make it and switch to it");
    assert.deepEqual(run, ["switch --no-track -c idea"]);
    assert.equal(page.texts[0], "“idea” is there, and what you commit goes into it");
});

test("a fetch says how far it is, and a pull takes over what is new when nothing has to be joined", async () => {
    // This is what comes from Git 2.56, which writes one line over the other.
    const said =
        "remote: Counting objects:  50% (2/4)\rremote: Counting objects: 100% (4/4), done.\nUnpacking objects: 100% (4/4)\n";
    const { run, glint } = startGit(() => said, ended(...head, "# branch.ab +0 -2"));
    const page = await (await glint).run(BRANCHES, ROOT);
    await page.press("Fetch");
    assert.deepEqual(page.progress.slice(-2), [
        { done: 4, of: 4, text: "Counting objects" },
        { done: 4, of: 4, text: "Unpacking objects" },
    ]);
    await page.press("Pull");
    assert.deepEqual(run, ["fetch --progress --all", "fetch --progress", "merge --ff-only @{upstream}"]);
    assert.equal(page.texts[0], "2 commits are pulled");
});

test("when both sides have gone on, a pull changes nothing, and the page says how to join them", async () => {
    const { run, glint } = startGit(() => "");
    const page = await (await glint).run(BRANCHES, ROOT);
    await page.press("Pull");
    assert.deepEqual(run, ["fetch --progress"]);
    assert.match(page.texts[0], /“git pull --no-rebase” makes a merge/);
});

test("a push goes to the branch's own place on the server, and is never forced", async () => {
    const refusal = " ! [rejected]        main -> main (non-fast-forward)\nerror: failed to push some refs";
    const { run, glint } = startGit(() => ({ text: refusal, code: 1 }));
    const page = await (await glint).run(BRANCHES, ROOT);
    await page.press("Push");
    assert.deepEqual(run, ["push --progress"]);
    assert.match(page.texts[0], /^The server has commits that aren't here/);
});

test("a branch that is opened shows its commits", async () => {
    const page = await (await startGit(() => "").glint).run(BRANCHES, ROOT);
    await page.open(0);
    assert.deepEqual([page.title, page.rows[0][0]], ["History of “fix/größe”", "More of it"]);
    await page.press("Back");
    assert.equal(page.title, "Branches");
});

test("while no branch is checked out, the page says at which commit the folder is", async () => {
    const status = ended("# branch.oid 096eb9ea9925ee66c9075f9d6e7d0d4366b624c8", "# branch.head (detached)");
    const page = await (await startGit(() => "", status).glint).run(BRANCHES, ROOT);
    assert.match(page.texts[0], /^No branch is checked out: the folder has the files of commit 096eb9e\./);
    assert.ok(!page.buttons.includes("Push"));
});
