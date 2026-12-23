// Tests “Commit…” while a merge or a rebase is under way.

import assert from "node:assert/strict";
import { test } from "node:test";
import { type Started } from "glint/test";
import { makeRepository } from "./repository.ts";
import { answering, ended, inRepository, ROOT, start } from "./start.ts";

const COMMIT = "Commit…";

/** A repository in which a merge has stopped, as `git status` wrote it, and what else the page asks about it. */
const merging = {
    "rev-parse": inRepository,
    remote: "",
    "for-each-ref": "",
    status: ended(
        "# branch.oid 5f0c2f2fd9c1f8f7a0f7c9f1d6f2f4b7c1f7a8d3",
        "# branch.head main",
        "u UU N... 100644 100644 100644 100644 9f5ea0d2 2b6c1f55 8a1218a1 both.txt",
        "1 A. N... 000000 100644 100644 00000000 3b18e512 from there.txt",
    ),
    "cat-file":
        "REBASE_HEAD missing\n8d1e2b commit 210\nCHERRY_PICK_HEAD missing\nREVERT_HEAD missing\nrefs/bisect/bad missing\n",
};

test("a merge is ended when all that was in conflict is resolved", async () => {
    const run: string[] = [];
    let withMarks = "both.txt\0";
    const answers = {
        ...merging,
        grep: () => ({ text: withMarks, code: withMarks ? 0 : 1 }),
        add: (_: string[], { input }: Started) => void run.push(`add ${input}`),
        merge(args: string[]) {
            run.push(args.join(" "));
            answers.status = ended("# branch.oid 8d1e2b", "# branch.head main");
            answers["cat-file"] = merging["cat-file"].replace("8d1e2b commit 210", "MERGE_HEAD missing");
        },
    };
    const glint = await start(answering(answers));
    const page = await glint.run(COMMIT, ROOT);
    assert.match(page.texts[0], /^A merge is under way\./);
    assert.deepEqual([page.rows[0][1], page.ticked], [{ chip: "changed on both sides", tone: "bad" }, { table: [1] }]);
    await assert.rejects(page.press("Go on with the merge"), /Resolve what is in conflict, and tick it/);
    await page.tick(0);
    await assert.rejects(page.press("Go on with the merge"), /“both\.txt” still has the marks of a conflict in it/);
    withMarks = "";
    await page.press("Go on with the merge");
    assert.deepEqual([run, page.notices], [["add both.txt", "merge --continue"], ["The merge is done"]]);
});

test("a merge with more conflicts than fit into the arguments of a command is ended, too", async () => {
    const paths = Array.from({ length: 900 }, (_, at) => `sources/of a very large part/${at}/index.ts`);
    const conflicts = paths.map((path) => `u UU N... 100644 100644 100644 100644 9f5ea0d2 2b6c1f55 8a1218a1 ${path}`);
    const looked: string[] = [];
    let left = "";
    const answers = {
        ...merging,
        status: ended("# branch.oid 5f0c2f2f", "# branch.head main", ...conflicts),
        grep(args: string[]) {
            assert.ok(args.join(" ").length < 32_000, "Windows takes no more than 32,767 characters");
            const names = args.slice(args.indexOf("--") + 1);
            looked.push(...names);
            return names.includes(left) ? ended(left) : { code: 1 };
        },
        add: "",
        merge: () => void (answers.status = ended("# branch.oid 8d1e2b", "# branch.head main")),
    };
    const page = await (await start(answering(answers))).run(COMMIT, ROOT);
    await page.tick(...paths.keys());
    left = paths[850];
    await assert.rejects(page.press("Go on with the merge"), /“index\.ts” still has the marks of a conflict in it/);
    [left, looked.length] = ["", 0];
    await page.press("Go on with the merge");
    assert.deepEqual(looked, paths);
});

test("there is no commit when a merge has begun since, as it would leave out most of what came in", async () => {
    const committed = { "a.txt": "a", "b.txt": "b" };
    const repository = makeRepository({ committed, folder: { ...committed, "a.txt": "a 2" } });
    let work = "";
    const glint = await start((args, about) => (work && args[0] === "cat-file" ? work : repository.git(args, about)));
    const page = await glint.run(COMMIT, ROOT);
    await page.fill("What it does, in a line", "Only a.txt");
    // Somebody ran it in a terminal, and it brought another “b.txt”.
    work = merging["cat-file"];
    for (const files of [repository.folder, repository.staged()]) files["b.txt"] = "b of theirs";
    await page.press("Commit 1 file");
    assert.equal(repository.last()?.message, "Begin\n");
    assert.equal(page.texts[0], "The repository has changed since, so there is no commit yet. Look at it again");
    assert.match(page.texts[1], /^A merge is under way\./);
    assert.deepEqual([page.rows[0][0], page.ticked], ["b.txt", { table: [0] }]);
    assert.ok(page.buttons.includes("Go on with the merge"));
});

test("a rebase that goes on and stops at a later commit isn't said to have failed", async () => {
    // Git 2.56 said this, and ended with 1 both times.
    const [again, no] = ["error: could not apply 5c3e1f2... Second", "error: Committing is not possible"];
    const stopped = ended("# branch.oid 5f0c2f2f", "# branch.head (detached)", "1 M. N... 1 1 1 4b 5c a.txt");
    const answers = {
        ...merging,
        "cat-file": merging["cat-file"].replace("REBASE_HEAD missing", "8d1e2b commit 210"),
        status: stopped,
        rebase: () => ({ errors: no, code: 1 }),
    };
    const page = await (await start(answering(answers))).run(COMMIT, ROOT);
    await page.press("Go on with the rebase");
    assert.deepEqual(page.texts.slice(0, 2), ["Git didn't go on", `\`\`\`\n${no}\n\`\`\``]);
    answers.rebase = () => {
        answers.status = stopped.replace("5f0c2f2f", "77ab01cd");
        return { errors: again, code: 1 };
    };
    await page.press("Go on with the rebase");
    assert.deepEqual(page.texts.slice(0, 2), ["It went on, and has stopped again", `\`\`\`\n${again}\n\`\`\``]);
});
