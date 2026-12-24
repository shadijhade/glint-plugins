// Runs Git. Nothing that it does here waits for somebody at a terminal, and what goes wrong is said in plain words.

import { Exited, run, type Data, type Item, type Ran, type Showing } from "glint";
import { say } from "./words.ts";

/** Nobody sees the terminal that Git has here: neither it nor SSH may ask anything there, and no editor may open. */
const ENVIRONMENT = {
    GIT_TERMINAL_PROMPT: "0",
    SSH_ASKPASS_REQUIRE: "force",
    GIT_EDITOR: ":",
    GIT_SEQUENCE_EDITOR: ":",
    // Whoever only looks doesn't hinder a Git that the person runs at the same time.
    GIT_OPTIONAL_LOCKS: "0",
};

/** Names and messages are in UTF-8, whatever the person has set. */
const UNICODE = ["core.quotepath=false", "i18n.commitencoding=utf-8", "i18n.logoutputencoding=utf-8"];

/** For answers that code reads. A `*` in a name stands for nothing else then. */
const PLAIN = [
    "--no-pager",
    "--literal-pathspecs",
    ...["color.ui=false", ...UNICODE].flatMap((setting) => ["-c", setting]),
];

/** The codes with which Git ends when it went well, when it refuses something, and when it can't do it. */
const ENDS = [0, 1, 128, 255];

/** Arguments with which Git reads the paths from its input. There can be more of them than Windows takes as arguments. */
export const FROM_INPUT = ["--pathspec-from-file=-", "--pathspec-file-nul"];

/** So many paths fit into the arguments of a command, for which Windows has 32,767 characters. */
const AT_ONCE = 100;

export interface How {
    input?: Data;
    env?: Record<string, string>;
    codes?: readonly number[];
}

/** Runs Git in a folder. */
export async function git(folder: Item | string, args: readonly string[], how: How = {}): Promise<Ran> {
    try {
        return await run("git", args, { ...how, in: folder, env: { ...ENVIRONMENT, ...how.env } });
    } catch (error) {
        throw await explained(error);
    }
}

/** What Git answers to a question. */
export async function ask(folder: Item | string, args: readonly string[], how?: How): Promise<string> {
    const { text } = await git(folder, [...PLAIN, ...args], how);
    return text;
}

/** The names of files that Git answers to a question about `paths`, for a command that reads none from its input. */
export async function askAbout(
    folder: Item | string,
    args: readonly string[],
    paths: readonly string[],
    how?: How,
): Promise<string[]> {
    const names: string[] = [];
    for (let at = 0; at < paths.length; at += AT_ONCE) {
        const answer = await ask(folder, [...args, "--", ...paths.slice(at, at + AT_ONCE)], how);
        for (const name of answer.split("\0")) if (name) names.push(name);
    }
    return names;
}

/** What Git answers, as it comes. `longest` is for how many milliseconds. */
export async function* stream(
    folder: Item | string,
    args: readonly string[],
    { longest, ...how }: How & { longest?: number } = {},
): AsyncGenerator<Uint8Array<ArrayBuffer>, void> {
    const all = { ...how, in: folder, env: { ...ENVIRONMENT, ...how.env } };
    const answer = run("git", [...PLAIN, ...args], all).stream();
    try {
        yield* longest === undefined ? answer : within(longest, answer);
    } catch (error) {
        throw await explained(error);
    }
}

/** The parts of a long answer as they come. A NUL ends each of them. */
export async function* parts(...asked: Parameters<typeof stream>): AsyncGenerator<string, void> {
    const decoder = new TextDecoder();
    let begun = "";
    for await (const bytes of stream(...asked)) {
        const whole = (begun + decoder.decode(bytes, { stream: true })).split("\0");
        begun = whole.pop() ?? "";
        yield* whole;
    }
}

/** What comes within so many milliseconds. A Git that goes far back can be silent for longer than that. */
async function* within<Part>(milliseconds: number, coming: AsyncIterableIterator<Part>): AsyncGenerator<Part, void> {
    const { promise: late, resolve } = Promise.withResolvers<{ done: true }>();
    const timer = setTimeout(() => resolve({ done: true }), milliseconds);
    try {
        for (;;) {
            const next = await Promise.race([coming.next(), late]);
            if (next.done) return;
            yield next.value;
        }
    } finally {
        clearTimeout(timer);
        // Nobody waits for this, as it ends only with the next that comes.
        void coming.return?.();
    }
}

/**
 * Has Git do something that it may refuse, for a reason that the person has to read: what it said then, and nothing when
 * it went well. What hooks say is among it.
 */
export async function attempt(
    folder: Item | string,
    args: readonly string[],
    how?: Omit<How, "codes">,
): Promise<string | undefined> {
    const { code, text, errors } = await git(folder, args, { ...how, codes: ENDS });
    return code === 0 ? undefined : errors.trim() || text.trim() || say("It gave no reason");
}

/**
 * The same for what takes long, and says how far it is. Git writes that among its errors, which a plugin gets only at the
 * end. So this has Git run itself in a shell that puts both into its output.
 */
export async function attemptAloud(
    { progress }: Showing,
    folder: Item | string,
    args: readonly string[],
): Promise<string | undefined> {
    const aloud = run("git", ["-c", "alias.aloud=!git 2>&1", "aloud", ...args], { in: folder, env: ENVIRONMENT });
    const said = [];
    try {
        for await (const line of aloud.lines()) {
            // "remote: Counting objects:  45% (9/20)"
            const [, what, done, of] = /^(?:remote: )?(.+): +\d+% \((\d+)\/(\d+)\)/.exec(line) ?? [];
            if (what) await progress(Number(done), Number(of), what);
            else said.push(line);
        }
    } catch (error) {
        if (error instanceof Exited) return said.join("\n").trim() || say("It gave no reason");
        throw await explained(error);
    }
}

/** An `error` of a program as the person can read it. */
async function explained(error: unknown): Promise<unknown> {
    if (error instanceof Exited) return new Error(reason(error), { cause: error });
    if (error instanceof Error && error.name === "AbortError") return error;
    const isThere = await run("git", ["--version"]).then(
        () => true,
        () => false,
    );
    return isThere ? error : new Error(say("Git isn't on this PC. Get it from git-scm.com"), { cause: error });
}

/** Why Git failed, in a sentence. */
function reason({ code, errors }: Exited): string {
    const [trust] = /git config --global --add safe\.directory .+/.exec(errors) ?? [];
    if (trust) {
        return say("Git doesn't trust this folder, as it belongs to another account. If you do, run: {command}", {
            command: trust,
        });
    }
    if (errors.includes("not a git repository")) return say("This is in no Git repository");
    const [lock] = /(?<=').+\.lock(?=')/.exec(errors) ?? [];
    if (lock) {
        return say(
            "Another Git is at work in this repository. Try again when it is done. If there is none, delete “{path}”",
            {
                path: lock,
            },
        );
    }
    if (errors.includes("git config --global user.email")) {
        return say("Git doesn't know your name and address yet. Tell it in a terminal: {name}, and then {address}", {
            name: 'git config --global user.name "Anna Berg"',
            address: "git config --global user.email anna@example.com",
        });
    }
    // It didn't understand the arguments.
    if (code === 129) return say("This Git is too old. Get a new one from git-scm.com");
    const [said] = errors.match(/(?<=^(?:fatal|error): ).+/m) ?? errors.trim().split("\n").slice(-1);
    return said || say("Git ended with the code {code}", { code: String(code) });
}
