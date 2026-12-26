// Everything there is to do with the plugins in this repository. It needs Deno and nothing else.
//
//     deno task make word-count       makes a new one, without Glint: --author "Ada" --name "Word Count" --begins command
//     deno task take word-count       takes a plugin over from Glint, where it was made on this PC
//     deno task try word-count        has the Glint on this PC run it from here. Again: no longer
//     deno task check word-count      looks at it as the marketplace does
//     deno task serve                 has the marketplace on this PC, for a debug build of Glint
//
// Without a name, `check` is for all plugins. The workflows of GitHub have commands of their own: `look` and `propose`
// for what is sent in with the form, `pull` for a pull request, `publish`, `site` and `counts`. `sdk` takes over the
// module `glint` from a folder with Glint's code.

import { appendFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { check } from "../sdk/check/check.js";
import { cardFaults } from "./lib/card.js";
import { glintsFolder, take, tryOut } from "./lib/glint.js";
import { GitHub } from "./lib/github.js";
import { textsFor } from "./lib/llms.js";
import { make } from "./lib/make.js";
import { asJson, countsIn, countsOf, idsIn, pagesIn, pluginsIn, publishedIn, revokedIn, siteOf } from "./lib/market.js";
import { packageFaults } from "./lib/npm.js";
import { propose, stepsIn } from "./lib/propose.js";
import { makeReleases, ownerOn, waitingIn } from "./lib/publish.js";
import { readPull } from "./lib/pull.js";
import { inMarkdown, inTerminal } from "./lib/report.js";
import { serve } from "./lib/serve.js";
import { putInto, sentWith } from "./lib/submission.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
        data: { type: "string" },
        out: { type: "string" },
        looked: { type: "string" },
        begins: { type: "string" },
        name: { type: "string" },
        author: { type: "string" },
    },
});
const [command, ...names] = positionals;
const env = process.env;

const folderOf = (id) => {
    const folder = join(ROOT, "plugins", id);
    if (!existsSync(folder)) throw new Error(`plugins/${id} isn't there`);
    return folder;
};

const named = (id) => {
    if (!id) throw new Error(`Say which plugin: deno task ${command} word-count`);
    return id;
};

/** Looks at the plugin in `folder` as Glint does, and at what its card needs. */
async function checked(folder) {
    const { steps, ...found } = await check(folder, { packages: packageFaults });
    const all = [...steps, { name: "card", faults: cardFaults(found) }];
    return { ...found, steps: all, isFine: all.every(({ faults }) => faults.length === 0) };
}

/** Looks at the plugin in `folder`, and says what it finds. */
async function lookAt(folder) {
    const found = await checked(folder);
    console.log(inTerminal(found));
    return found;
}

/** For whoever reads the run on GitHub. */
const summary = (text) => env.GITHUB_STEP_SUMMARY && appendFileSync(env.GITHUB_STEP_SUMMARY, `${text}\n`);

/** What has set off the run on GitHub. */
const event = () => JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, "utf8"));

const number = (name) => (env[name] ? Number(env[name]) : undefined);
const github = () => new GitHub(env.GITHUB_REPOSITORY, env.GITHUB_TOKEN);

const COMMANDS = {
    make([id]) {
        make(ROOT, named(id), values);
        console.log(`plugins/${id} is there, and works. Look at it after each change with: deno task check ${id}`);
        return true;
    },

    take([id]) {
        take(ROOT, named(id));
        console.log(`plugins/${id} is there, as Glint has it. Look at it with: deno task check ${id}`);
        return true;
    },

    try([id]) {
        const isTaken = tryOut(ROOT, named(id));
        console.log(isTaken ? `Glint runs ${id} from here now.` : `Glint no longer has ${id}.`);
        console.log(`(${join(glintsFolder(), id)})`);
        return true;
    },

    async check(ids) {
        const waiting = () => (values.data ? waitingIn(ROOT, values.data) : idsIn(ROOT));
        let isFine = true;
        for (const id of ids.length > 0 ? ids : waiting()) isFine = (await lookAt(folderOf(id))).isFine && isFine;
        return isFine;
    },

    async serve([port = "8790"]) {
        await serve(ROOT, Number(port));
        console.log(`The marketplace is at http://localhost:${port}/. A debug build of Glint reads it with`);
        console.log(`    GLINT_PLUGIN_MARKET=http://localhost:${port}/`);
        return undefined;
    },

    /** Looks at the plugin in the form that was filled in, and writes down what it finds. Its code runs here. */
    async look() {
        const { id, files, fault } = await sentWith(event().issue.body);
        let steps = [];
        if (fault) {
            console.log(fault.text);
        } else {
            const folder = join(ROOT, "out", "sent", id);
            putInto(folder, files);
            ({ steps } = await lookAt(folder));
        }
        mkdirSync(dirname(resolve(values.out)), { recursive: true });
        writeFileSync(values.out, asJson(steps));
        if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `id=${id ?? ""}\n`);
        return true;
    },

    /** Makes a pull request of the plugin in the form, once `look` has found nothing, and answers whoever sent it. */
    propose() {
        const steps = existsSync(values.looked) ? stepsIn(readFileSync(values.looked, "utf8")) : undefined;
        const published = publishedIn(values.data);
        const { issue } = event();
        return propose({ root: ROOT, issue, steps, published, keeper: number("KEEPER_ID"), github: github() });
    },

    /** Looks at the pull request whose merge the repository in the folder named has at `HEAD`. */
    async pull([merged]) {
        const root = resolve(merged);
        const pull = readPull({ root, data: values.data, author: number("AUTHOR_ID"), keeper: number("KEEPER_ID") });
        let isFine = pull.faults.length === 0;
        for (const fault of pull.faults) console.log(`✗ ${fault}`);
        if (!isFine) summary(`## This pull request\n\n${pull.faults.map((fault) => `- ❌ ${fault}\n`).join("")}`);
        for (const id of pull.removed) summary(`${id} is taken out. Whoever has it keeps it.`);
        for (const id of pull.ids) {
            const { faults, fresh } = pull.sent.get(id);
            const { steps, ...found } = await checked(join(root, "plugins", id));
            const all = { ...found, steps: [{ name: "sending", faults }, ...steps] };
            all.isFine &&= faults.length === 0;
            console.log(inTerminal(all));
            summary(inMarkdown(all, fresh));
            isFine &&= all.isFine;
        }
        return isFine;
    },

    /** Makes the packages of what isn't out yet. */
    async publish() {
        const out = resolve(values.out);
        rmSync(out, { recursive: true, force: true });
        const ownerOf = ownerOn(github(), number("KEEPER_ID"), ROOT);
        const tags = await makeReleases({
            root: ROOT,
            data: values.data,
            out,
            date: new Date().toISOString(),
            ownerOf,
        });
        console.log(tags.length === 0 ? "Everything is out." : `To come out: ${tags.join(", ")}`);
        return true;
    },

    /** Writes the marketplace's site of what is out. */
    site() {
        const site = siteOf({
            plugins: pluginsIn(ROOT),
            published: publishedIn(values.data),
            revoked: revokedIn(ROOT),
            pages: pagesIn(ROOT),
            counts: countsIn(values.data),
            glint: number("KEEPER_ID"),
        });
        for (const [path, bytes] of textsFor(ROOT)) site.set(path, bytes);
        putInto(resolve(values.out), site);
        console.log(`${site.size} files are in ${values.out}`);
        return true;
    },

    /** Prints how often each plugin was installed, by a file with all that GitHub's API says of the releases. */
    counts([releases]) {
        const pages = JSON.parse(readFileSync(releases, "utf8"));
        console.log(JSON.stringify(countsOf(pages.flat()), undefined, 2));
        return true;
    },

    sdk([glint]) {
        const from = join(glint ?? "", "crates", "glint-core", "plugin-sdk");
        if (!glint || !existsSync(from)) throw new Error("Name a folder with Glint's code: deno task sdk ../glint");
        const to = join(ROOT, "sdk");
        rmSync(to, { recursive: true, force: true });
        // Its tests are run where it is written.
        cpSync(from, to, { recursive: true, filter: (path) => path !== join(from, "test") });
        console.log(`sdk/ is as it is in ${from}`);
        return true;
    },
};

try {
    if (!Object.hasOwn(COMMANDS, command ?? "")) {
        throw new Error(
            "Say what to do: make, take, try, check or serve. The first lines of tools/plugins.js say more",
        );
    }
    // `serve` goes on until it is ended.
    const isFine = await COMMANDS[command](names);
    if (isFine !== undefined) process.exitCode = isFine ? 0 : 1;
} catch (error) {
    console.error(error.message);
    process.exitCode = 1;
}
