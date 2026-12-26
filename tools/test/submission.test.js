// Plugins that are sent in with the form: how they are read, and what comes of them.

import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { filesIn } from "../../sdk/check/folder.js";
import { publishedIn, withRelease } from "../lib/market.js";
import { propose, stepsIn } from "../lib/propose.js";
import { fileIn, isSubmission, pluginIn as pluginInZip, sentWith } from "../lib/submission.js";
import { zipOf } from "../lib/zip.js";
import { Played } from "./github.js";
import { PICTURE, commit, git, manifestOf, pluginIn, scratch, withFiles } from "./scratch.js";

const DATE = "2026-12-23T10:00:00.000Z";
const KEEPER = 1;
const [ADA, BOB] = [
    { id: 2, login: "ada", type: "User" },
    { id: 3, login: "bob", type: "User" },
];

/** What the other machine finds where nothing is wrong. */
const STEPS = ["files", "manifest", "card", "news", "code", "packages", "types", "start"];
const FINE = STEPS.map((name) => ({ name, faults: [] }));

const ADDRESS = "https://github.com/user-attachments/files/36641092/word-count-1.0.0.zip";

test("the form's file is found in the text of its issue", () => {
    const body = `### The file\n\n[word-count-1.0.0.zip](${ADDRESS})\n\n### Anything to say about it?\n\nNo`;
    assert.equal(fileIn(body), ADDRESS);
    assert.equal(fileIn(body.replaceAll("\n", "\r\n")), ADDRESS);
    assert.ok(isSubmission(body));
    // Only what is in its own box counts.
    assert.equal(fileIn(`### The file\n\n_No response_\n\n### Anything to say about it?\n\n${ADDRESS}`), undefined);
    assert.equal(fileIn("### The file\n\n[a.zip](https://example.com/user-attachments/files/1/a.zip)"), undefined);
    assert.equal(fileIn(`${ADDRESS}`), undefined);
    assert.ok(!isSubmission("It doesn't work") && !isSubmission(null));
});

test("a file that was put in later counts, wherever the cursor was", () => {
    const later = "https://github.com/user-attachments/files/136641093/word-count-1.0.0.zip";
    const boxes = [
        `### The file\n\n[a.zip](${ADDRESS})`,
        "### Anything to say about it?\n\nNo",
        "### It is yours to send",
    ];
    const [file, notes, mine] = boxes;
    const link = `[a.zip](${later})`;
    // GitHub has the cursor before all of the text when somebody begins to edit it.
    assert.equal(fileIn([link, ...boxes].join("\n\n")), later);
    assert.equal(fileIn([file, link, notes, mine].join("\n\n")), later);
    assert.equal(fileIn([file.replace("[", `${link}[`), notes, mine].join("\n\n")), later);
    assert.equal(fileIn([...boxes, link].join("\n\n")), later);
    // An example that belongs to what there is to say isn't the plugin.
    assert.equal(fileIn([file, notes, link, mine].join("\n\n")), ADDRESS);
});

/** The zip that Glint makes of the plugin in `folder`: all of it, in a folder with its name. */
function zipFor(id, folder, more = {}) {
    const files = [...filesIn(folder).files, ...Object.entries(more).map(([path, text]) => [path, Buffer.from(text)])];
    return zipOf(new Map(files.map(([path, bytes]) => [`${id}/${path}`, bytes])));
}

test("a zip has the plugin's folder in it, and what is for its maker stays out", (t) => {
    const folder = pluginIn(scratch(t), "word-count", { $schema: "./.glint/plugin.schema.json" });
    const home = { ".glint/glint.d.ts": "", "tsconfig.json": "{}", "AGENTS.md": "", "node_modules/a/index.js": "" };
    const { id, files } = pluginInZip(zipFor("word-count", folder, home));
    assert.equal(id, "word-count");
    assert.deepEqual([...files.keys()].sort(), ["README.md", "icon.svg", "main.ts", "plugin.json"]);
    assert.equal(JSON.parse(files.get("plugin.json")).$schema, "../../sdk/plugin.schema.json");

    const flat = zipOf(new Map([["plugin.json", Buffer.from("{}")]]));
    const two = zipOf(
        new Map([
            ["a/plugin.json", Buffer.from("{}")],
            ["b/plugin.json", Buffer.from("{}")],
        ]),
    );
    for (const zip of [flat, two, zipOf(new Map())]) assert.throws(() => pluginInZip(zip), /one folder in it/);
});

test("what can't be read is said in words", async () => {
    const played = new Played();
    const found = async (file) => (await sentWith(played.sends(ADA, file).body, played.fetch)).fault?.text;
    assert.equal(await found(undefined), 'There is no file in the box "The file"');
    assert.match(await found(Buffer.from("no zip")), /^The file can't be taken: it is no zip/);
    const named = (id) => zipOf(new Map([[`${id}/plugin.json`, Buffer.from("{}")]]));
    assert.match(await found(named("Word Count")), /^"Word Count" can't be its folder's name/);
    assert.match(await found(named("glint")), /something of Glint's own/);
    assert.equal(await found(named("word-count")), undefined);
    // That isn't the fault of whoever sent it.
    const gone = "### The file\n\nhttps://github.com/user-attachments/files/99/a.zip";
    await assert.rejects(sentWith(gone, played.fetch), /GitHub answers 404/);
});

test("the steps of the other machine are taken as they have to be, and no further", () => {
    const steps = [{ name: "code", faults: [{ text: "a".repeat(5_000), file: "a.ts", line: 3, more: "x" }], other: 1 }];
    const [{ faults, ...step }] = stepsIn(JSON.stringify(steps));
    assert.deepEqual(step, { name: "code" });
    assert.deepEqual(faults, [{ text: "a".repeat(1_000), file: "a.ts", line: 3 }]);
    assert.equal(
        stepsIn(JSON.stringify([{ name: "code", faults: Array(90).fill({ text: "" }) }]))[0].faults.length,
        50,
    );
    assert.deepEqual(stepsIn('[{"name": "tests", "faults": [], "passed": 4, "printed": "x"}]'), [
        { name: "tests", faults: [], passed: 4, printed: "x" },
    ]);
    assert.throws(() => stepsIn('{"name": "code"}'));
});

const later = { version: "1.1.0" };
const PICTURES = { "pictures/1.png": PICTURE };

/** A repository with the plugin "known" of Bob's, which is out, as a workflow has it, and a GitHub to go with it. */
function repository(t) {
    const [origin, root, data] = [scratch(t), scratch(t), scratch(t)];
    git(origin, "init", "--quiet", "--bare");
    git(root, "init", "--quiet", "--initial-branch=master");
    git(root, "remote", "add", "origin", origin);
    withFiles(root, { ".gitignore": "out/\n" });
    pluginIn(root, "known", { name: "Known" });
    commit(root);
    git(root, "push", "--quiet", "origin", "master");
    const out = { manifest: manifestOf("known"), date: DATE, size: 1, sha256: "" };
    withFiles(data, { "published/known.json": withRelease(undefined, out, BOB.id) });
    const played = new Played();
    const made = scratch(t);

    /** What a plugin called `id` with these keys and files is when it is sent in. */
    const zip = (id, set, files) => zipFor(id, pluginIn(made, id, set, { ...PICTURES, ...files }));

    /** A run of the workflow for `issue`, on a machine of its own. */
    const runs = async (issue, steps = FINE) => {
        const machine = scratch(t);
        git(machine, "clone", "--quiet", "--branch=master", origin, ".");
        const published = publishedIn(data);
        const { asked: github, fetch: get } = played;
        return propose({ root: machine, issue, steps, published, keeper: KEEPER, github, get });
    };

    /** What the branch called `submission/<id>` has: who wrote its commit, what it is called, and the files in it. */
    const branch = (id) => {
        const asked = ["log", "-1", "--format=%an <%ae>%n%cn%n%s", `submission/${id}`];
        const [author, committer, title] = git(origin, ...asked).split("\n");
        const names = git(origin, "ls-tree", "-r", "--name-only", `submission/${id}`, `plugins/${id}/`)
            .trim()
            .split("\n");
        played.commits.set(`submission/${id}`, [{ commit: { author: { email: /<(.*)>/.exec(author)[1] } } }]);
        return { author, committer, title, names: names.map((name) => name.slice(`plugins/${id}/`.length)) };
    };
    const head = (id) => git(origin, "rev-parse", `submission/${id}`).trim();
    return { played, zip, runs, branch, head };
}

const NEWS = { "CHANGELOG.md": "## 1.1.0\n\n- Counts faster\n" };

test("a plugin without a fault becomes a pull request in the name of whoever sent it", async (t) => {
    const { played, zip, runs, branch } = repository(t);
    const issue = played.sends(ADA, zip("word-count", { name: "Word Count" }, { "out/a.txt": "kept" }));
    assert.equal(await runs(issue), true);
    assert.deepEqual(branch("word-count"), {
        author: "ada <2+ada@users.noreply.github.com>",
        committer: "github-actions[bot]",
        title: "Word Count 1.0.0",
        names: ["README.md", "icon.svg", "main.ts", "out/a.txt", "pictures/1.png", "plugin.json"],
    });
    const [pull] = played.pulls.values();
    assert.deepEqual(
        [pull.title, pull.head.ref, pull.base.ref],
        ["Word Count 1.0.0", "submission/word-count", "master"],
    );
    assert.match(
        pull.body,
        /^Sent in by @ada with #1\. It is their first plugin here\.\n\nCloses #1\n\n## Word Count 1\.0\.0/,
    );
    assert.match(pull.body, /\n- Read the files and folders that it is used on\n/);
    assert.equal(issue.title, "word-count 1.0.0");
    const [{ body }, ...others] = played.said(issue.number);
    assert.deepEqual(others, []);
    assert.match(body, /\*\*Word Count 1\.0\.0\*\* is as it should be, and waits for somebody to read its code: #2\./);
    assert.match(body, /- ✅ Who sends it\n- ✅ Files\n/);
});

test("what is wrong with a plugin is said to whoever sent it, and nothing else is done", async (t) => {
    const { played, zip, runs } = repository(t);
    const issue = played.sends(ADA, zip("word-count"));
    const fault = { text: "It has no `x`, @bob", file: "main.ts", line: 3 };
    assert.equal(await runs(issue, [...FINE.slice(0, 3), { name: "code", faults: [fault] }]), true);
    assert.equal(played.pulls.size, 0);
    const [{ body }] = played.said(issue.number);
    assert.match(
        body,
        /\*\*word-count 1\.0\.0\*\* can't come in yet:\n\n- main\.ts, line 3: It has no \\`x\\`, @\u2060bob\n\n/,
    );
    assert.match(body, /press "Send it in…" in Glint once more/);

    // What can't even be read has a file to say it of, and no plugin.
    const broken = played.sends(ADA, Buffer.from("no zip"));
    assert.equal(await runs(broken, []), true);
    assert.match(played.said(broken.number)[0].body, /What you sent can't come in yet:\n\n- The file can't be taken/);
    assert.equal(broken.title, "A plugin");
});

test("a plugin without a picture, or with too little to say, has no card and can't come in", async (t) => {
    const { played, runs } = repository(t);
    const folder = pluginIn(scratch(t), "word-count", { description: "Counts words" });
    // The other machine is asked for nothing here: it could have left this out.
    const issue = played.sends(ADA, zipFor("word-count", folder));
    assert.equal(await runs(issue), true);
    assert.equal(played.pulls.size, 0);
    const [{ body }] = played.said(issue.number);
    assert.match(
        body,
        /can't come in yet:\n\n- plugin\.json, line 1: \\`description\\` has 12 characters, .*\n- It has no picture\. /,
    );
});

test("a machine that ends too early isn't the fault of whoever sent the plugin", async (t) => {
    const { played, zip, runs } = repository(t);
    const issue = played.sends(ADA, zip("word-count"));
    for (const steps of [null, [], FINE.slice(0, 4)]) {
        assert.equal(await runs(issue, steps), false);
        const [{ body }, ...others] = played.said(issue.number);
        assert.match(body, /couldn't be looked at\. That isn't because of what you sent/);
        assert.deepEqual(others, [], "there is one answer at a time");
    }
    assert.equal(played.pulls.size, 0);
});

test("whoever sends a plugin again renews what waits, and the issue of before is closed", async (t) => {
    const { played, zip, runs, branch, head } = repository(t);
    const first = played.sends(ADA, zip("word-count"));
    await runs(first);
    branch("word-count");
    const before = head("word-count");

    // A word was changed in the form.
    await runs(first);
    assert.equal(head("word-count"), before);
    assert.equal(played.pulls.size, 1);

    const other = played.sends(ADA, zip("letters"));
    await runs(other);
    const second = played.sends(ADA, zip("word-count", later, NEWS));
    await runs(second);
    assert.notEqual(head("word-count"), before);
    assert.ok(branch("word-count").names.includes("CHANGELOG.md"));
    const [pull] = played.pulls.values();
    assert.equal(played.pulls.size, 2);
    assert.equal(pull.title, "word-count 1.1.0");
    assert.match(pull.body, new RegExp(`^Sent in by @ada with #${second.number}\\.`));
    assert.deepEqual(
        [first.state, first.state_reason, other.state, second.state],
        ["closed", "not_planned", "open", "open"],
    );
    assert.equal(played.said(first.number).at(-1).body, `Sent in again with #${second.number}.`);
});

test("a name belongs to whoever sent it first", async (t) => {
    const { played, zip, runs, branch } = repository(t);
    const refused = async (user, file) => {
        const issue = played.sends(user, file);
        await runs(issue);
        return played.said(issue.number)[0].body;
    };
    // It is out already, or waits to be read.
    assert.match(await refused(ADA, zip("known", later, NEWS)), /There is a plugin called known by somebody else/);
    await runs(played.sends(ADA, zip("word-count")));
    branch("word-count");
    assert.match(await refused(BOB, zip("word-count")), /There is a plugin called word-count by somebody else/);
    assert.match(await refused(BOB, zip("known")), /1\.0\.0 is out already/);

    const more = { ...later, may: [{ write: "chosen", why: "To put them in order" }] };
    const mine = played.sends(BOB, zip("known", more, NEWS));
    await runs(mine);
    const { body } = [...played.pulls.values()].at(-1);
    assert.match(body, /^Sent in by @bob with #\d+\. The version before it is 1\.0\.0\./);
    assert.match(body, /\n- \*\*New:\*\* Change the files that it is used on\n/);
    assert.match(played.said(mine.number)[0].body, /is as it should be/);
});

test("names of files are looked at where nothing of the plugin runs", async (t) => {
    const { played, zip, runs } = repository(t);
    // On the machine that has looked at it, Windows has left out the dot.
    const issue = played.sends(ADA, zipOf(new Map([["word-count/main.ts.", Buffer.from("")]])));
    await runs(issue);
    assert.equal(played.pulls.size, 0);
    assert.match(played.said(issue.number)[0].body, /main\.ts\.: Not every PC can have a file called so/);
});

test("it is said when the repository doesn't let workflows open pull requests", async (t) => {
    const { played, zip, runs } = repository(t);
    played.letsRobots = false;
    await assert.rejects(
        runs(played.sends(ADA, zip("word-count"))),
        /GitHub answers 403 to POST \/pulls: GitHub Actions is not/,
    );
});

test("the folder that a plugin is put into has nothing of before", async (t) => {
    const { played, zip, runs, branch } = repository(t);
    await runs(played.sends(BOB, zip("known", later, { ...NEWS, "old.ts": "" })));
    assert.ok(branch("known").names.includes("old.ts"));
    const made = scratch(t);
    pluginIn(made, "known", { version: "1.2.0" }, { ...PICTURES, "CHANGELOG.md": "## 1.2.0\n\n- Less\n" });
    assert.ok(!readdirSync(join(made, "plugins", "known")).includes("old.ts"));
    await runs(played.sends(BOB, zipFor("known", join(made, "plugins", "known"))));
    assert.ok(!branch("known").names.includes("old.ts"));
});
