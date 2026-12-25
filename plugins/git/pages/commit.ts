// The page on which a commit is made: what goes into it, and what is written about it.

import { agents, ui, type Agent, type Call, type Content, type Page } from "glint";
import { push, remotesOf } from "../branches.ts";
import { ask } from "../git.ts";
import { showOutcome, type Outcome } from "../outcome.ts";
import { chosenFiles, nameOf, written, type Repository } from "../repository.ts";
import { commitTicked, goOn, withMarks } from "../staging.ts";
import { statusOf, type Change, type Status } from "../status.ts";
import { suggest, type Message } from "../suggest.ts";
import { sayWork, workIn, type Work } from "../under-way.ts";
import { say } from "../words.ts";
import { startChoice, type Choice } from "./choice.ts";
import { showHistoryOfFile } from "./history.ts";
import { canBePutAway, putPathAway } from "./stashes.ts";

/** How the repository is. */
interface State {
    status: Status;
    work?: Work;
    /** Whether that ends with a commit of all that is staged, for which Git has a message. */
    isBound: boolean;
    remotes: string[];
    /** Whether a server has the last commit already. */
    isOnServer: boolean;
}

/** A commit that is being made. */
interface Draft {
    repository: Repository;
    /** What the person chose. */
    paths: string[];
    /** Whether what has changed anywhere in the repository can go into it. */
    isWhole: boolean;
    state: State;
    choice: Choice;
    message: Message;
    /** What the person had written before the message of the last commit took its place. */
    typed: Message;
    /** The agents that can suggest one, what one of them has suggested last, and what it took the place of. */
    agents: Agent[];
    suggested?: Message;
    replaced?: Message;
    /** Whether it takes the place of the last commit. */
    isAmended: boolean;
    outcomes: Outcome[];
}

/** Shows what has changed at what the person chose, and commits what they tick of it. */
export async function commit(page: Call): Promise<void> {
    const { repository, paths } = await chosenFiles(page.items);
    const [state, found] = await Promise.all([read(repository), agents.found()]);
    const message = { title: "", more: "" };
    const show = () => page.show(() => view(page, draft));
    const draft: Draft = {
        repository,
        paths,
        isWhole: false,
        state,
        choice: startChoice(repository, [
            {
                label: say("Show its history"),
                icon: "rotate-ccw-clock",
                // The last commit has one that was renamed under the name before.
                when: ({ group, kind, from }) =>
                    draft.state.status.commit && group !== "new" && (kind !== "new" || from),
                press: ({ path, from, kind }) => {
                    const file = { now: from ?? path, isGone: kind === "deleted" || from !== undefined };
                    return showHistoryOfFile(page, repository, file, show);
                },
            },
            {
                label: say("Put it away"),
                icon: "archive",
                when: (change) => canBePutAway(change) && draft.state.status.commit && !draft.state.isBound,
                press: async ({ path }) => {
                    const outcome = await putPathAway(repository, path);
                    await list(draft);
                    draft.outcomes = [outcome];
                },
            },
        ]),
        message,
        typed: message,
        agents: found,
        isAmended: false,
        outcomes: [],
    };
    await listAnew(draft);
    show();
}

function view(page: Call, draft: Draft): Page {
    const { choice, isAmended, outcomes } = draft;
    const { status, work, isBound, remotes } = draft.state;
    const n = new Set([...choice.ticked].flatMap(({ path, files = [path] }) => files)).size;
    const label = isAmended ? say("Change the last commit") : say("Commit {n} files", { n });
    const off = !n && !isAmended;
    return ui.page(
        status.branch ? say("Commit to “{branch}”", { branch: status.branch }) : say("Commit"),
        outcomes.map(showOutcome),
        notesOn(draft),
        !isBound && [
            fields(draft),
            // The first is the one that was asked last. The others stand beside it by their names alone.
            draft.agents.map((agent, at) =>
                ui.button(
                    at === 0 ? say("Ask {agent} what to write", { agent: agent.name }) : agent.name,
                    () => askAgent(page, draft, agent),
                    { icon: at === 0 ? "sparkles" : undefined, off },
                ),
            ),
            draft.replaced && ui.button(say("Back to what was there"), () => takeBack(draft), { icon: "undo-2" }),
            switches(draft),
        ],
        choice.show(),
        work && isBound
            ? ui.button(say("Go on with the {work}", { work }), () => finish(page, draft, work), { main: true })
            : [
                  status.branch !== undefined &&
                      remotes.length > 0 &&
                      ui.button(say("Commit and push"), () => make(page, draft, true), { off }),
                  ui.button(label, () => make(page, draft, false), { main: true, off }),
              ],
    );
}

/** What the person has to know before they commit. */
function notesOn({ state: { status, work, isBound }, choice: { listing } }: Draft): Content {
    const { changes, inner } = listing;
    const changed = new Set(changes.filter(({ group }) => group === "changed").map(({ path }) => path));
    const inPart = changes.filter(({ group, path }) => group === "staged" && changed.has(path)).length;
    return [
        work && ui.note(sayWork(work), "warn"),
        !status.branch &&
            !isBound &&
            ui.note(
                say("No branch is checked out, so none will have this commit. Make one in “Branches…” first"),
                "warn",
            ),
        changes.some(({ group }) => group === "conflict") &&
            ui.note(say("Tick a file in conflict once you have resolved it")),
        inPart > 0 &&
            ui.note(
                say(
                    "{n} files are staged in part. Under “Staged” is what you staged of them, and under “Changed” all that is in them now",
                    { n: inPart },
                ),
            ),
        inner.length > 0 &&
            ui.note(
                say("Left out, as they are repositories of their own: {names}", {
                    names: inner.map(written).join(", "),
                }),
            ),
    ];
}

function fields(draft: Draft): Content {
    const { title, more } = draft.message;
    const write = (written: Partial<Message>) => void (draft.message = { ...draft.message, ...written });
    return [
        ui.input(say("What it does, in a line"), title, { id: "title", change: (title) => write({ title }) }),
        ui.input(say("More about it"), more, { id: "more", lines: 3, change: (more) => write({ more }) }),
    ];
}

function switches(draft: Draft): Content {
    const { isAmended, isWhole, state, choice } = draft;
    const { elsewhere } = choice.listing;
    return ui.columns(
        (isWhole || elsewhere > 0) &&
            ui.switch(say("All of the repository"), isWhole, {
                hint: isWhole ? undefined : say("{n} more changes are elsewhere in it", { n: elsewhere }),
                change: (isOn) => {
                    draft.isWhole = isOn;
                    return listAnew(draft);
                },
            }),
        state.status.commit !== undefined &&
            ui.switch(say("Change the last commit"), isAmended, {
                off: state.isOnServer,
                hint: state.isOnServer ? say("A server has it already, and others may have built on it") : undefined,
                change: (isOn) => amend(draft, isOn),
            }),
    );
}

/** Has an agent write the message. What the person has written stays there until it does. */
async function askAgent(page: Call, draft: Draft, { id, name }: Agent): Promise<void> {
    const { repository, state, choice, isAmended, message, suggested } = draft;
    const isSuggested = message === suggested;
    await page.progress(say("{agent} reads what goes into the commit", { agent: name }));
    const said = await suggest(id, {
        repository,
        status: state.status,
        changes: [...choice.ticked],
        isAmended,
        message,
        isSuggested,
        write(written) {
            if (!isSuggested && (message.title || message.more)) draft.replaced = message;
            draft.message = written;
            draft.suggested = written;
        },
    });
    const isWritten = draft.suggested !== suggested;
    const note = said || say("{agent} has suggested nothing", { agent: name });
    draft.outcomes = isWritten ? [] : [{ tone: "info", note }];
}

/** Brings back what stood there before an agent wrote something else. */
function takeBack(draft: Draft): void {
    draft.message = draft.replaced ?? draft.message;
    draft.replaced = undefined;
}

/** Fills in the message of the last commit, or what the person had written before. */
async function amend(draft: Draft, isOn: boolean): Promise<void> {
    draft.isAmended = isOn;
    draft.replaced = undefined;
    if (!isOn) {
        draft.message = draft.typed;
        return;
    }
    const last = await ask(draft.repository.root, ["log", "-1", "--format=%B", "--no-show-signature"]);
    const [title] = last.split("\n", 1);
    draft.typed = draft.message;
    draft.message = { title, more: last.slice(title.length).trim() };
}

/** Commits what is ticked, and closes the page unless something is left to be said. */
async function make(page: Call, draft: Draft, isPushed: boolean): Promise<void> {
    const { repository, choice, isAmended } = draft;
    const title = draft.message.title.trim();
    if (!title) throw new Error(say("Write in a line what the commit does"));
    if (await hasChanged(draft)) {
        const note = say("The repository has changed since, so there is no commit yet. Look at it again");
        draft.outcomes = [{ tone: "info", note }];
        return;
    }
    await refuseMarks(draft);

    await page.progress(say("Git makes the commit"));
    const { status, remotes } = draft.state;
    const message = `${title}\n\n${draft.message.more}`;
    const refusal = await commitTicked(repository, status, [...choice.ticked], { message, isAmended });
    if (refusal) {
        await list(draft);
        draft.outcomes = [{ tone: "bad", note: say("Git or one of its hooks refused the commit"), said: refusal }];
        return;
    }
    const note = isAmended ? say("The last commit is changed") : say("“{title}” is committed", { title });
    const outcomes: Outcome[] = [{ tone: "good", note }];
    if (isPushed) {
        // The person can stop the push, and then the page has to know of the commit.
        Object.assign(draft, { outcomes, isAmended: false, message: { title: "", more: "" }, replaced: undefined });
        await listAnew(draft);
        outcomes.push(await push(page, repository, status, remotes));
    }
    if (outcomes.every(({ tone }) => tone === "good")) end(page, outcomes);
}

/**
 * Reads anew what there is, and says whether the commit would be another one than the person saw when they pressed the
 * button, as somebody can have worked in a terminal meanwhile.
 */
async function hasChanged(draft: Draft): Promise<boolean> {
    const { choice, isAmended } = draft;
    const { size } = choice.ticked;
    const { branch, commit } = draft.state.status;
    await list(draft);
    const { status, isBound, isOnServer } = draft.state;
    // What came in with a merge would be left out of it where it isn't ticked.
    if (isBound) await listAnew(draft);
    const isOther = isAmended && (status.commit !== commit || isOnServer);
    if (isOther) await amend(draft, false);
    return isBound || isOther || status.branch !== branch || choice.ticked.size < size;
}

/** Goes on with what is under way, and closes the page when that is over. */
async function finish(page: Call, draft: Draft, work: Work): Promise<void> {
    const { listing, ticked } = draft.choice;
    const isNeeded = ({ group }: Change) => group === "conflict" || group === "staged";
    if (listing.changes.some((change) => isNeeded(change) && !ticked.has(change))) {
        throw new Error(say("Resolve what is in conflict, and tick it. What is staged has to stay ticked, too"));
    }
    await refuseMarks(draft);
    const { commit } = draft.state.status;
    const refusal = await goOn(draft.repository, work, [...ticked]);
    await listAnew(draft);
    const { status, isBound } = draft.state;
    // Git also ends with an error when it went on, and has stopped at a later commit.
    const hasGoneOn = !refusal || (isBound && status.commit !== commit);
    if (!hasGoneOn) draft.outcomes = [{ tone: "bad", note: say("Git didn't go on"), said: refusal }];
    else if (!isBound) end(page, [{ tone: "good", note: say("The {work} is done", { work }) }]);
    else draft.outcomes = [{ tone: "info", note: say("It went on, and has stopped again"), said: refusal }];
}

/** Says in the corner of the window what came of it all. */
function end(page: Call, outcomes: Outcome[]): void {
    for (const { note } of outcomes) page.notify(note);
    page.close();
}

/** Throws when a file that is ticked as resolved isn't. */
async function refuseMarks({ repository, choice }: Draft): Promise<void> {
    const conflicts = [...choice.ticked].filter(({ group }) => group === "conflict");
    const [path] = await withMarks(
        repository,
        conflicts.map((change) => change.path),
    );
    if (path)
        throw new Error(
            say("“{name}” still has the marks of a conflict in it. Resolve that first", { name: nameOf(path) }),
        );
}

/** Reads how the repository is now, and lists what can go into the commit. */
async function list(draft: Draft): Promise<void> {
    draft.state = await read(draft.repository);
    const { status, isBound } = draft.state;
    await draft.choice.take(status, draft.isWhole || isBound ? [""] : draft.paths);
}

/** The same, and ticks what goes in unless the person says something else: what is staged, or all when nothing is. */
async function listAnew(draft: Draft): Promise<void> {
    await list(draft);
    const { choice, state } = draft;
    const { changes } = choice.listing;
    const staged = changes.filter(({ group }) => group === "staged");
    // What else has changed may have nothing to do with a merge or the like that is under way.
    const isAll = !staged.length && !state.isBound;
    choice.ticked = new Set(isAll ? changes.filter(({ group }) => group !== "conflict") : staged);
}

async function read(repository: Repository): Promise<State> {
    const { root } = repository;
    const status = await statusOf(root);
    const [work, remotes, servers] = await Promise.all([
        workIn(root, status),
        remotesOf(repository),
        status.commit ? ask(root, ["for-each-ref", "--count=1", "--contains=HEAD", "refs/remotes"]) : "",
    ]);
    return { status, work, isBound: work !== undefined && work !== "bisect", remotes, isOnServer: servers !== "" };
}
