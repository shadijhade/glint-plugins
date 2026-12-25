// The page of a repository's branches: which there are, and what can be done with them.

import { ui, type Block, type Call, type Content, type Filled, type ListOptions, type Value } from "glint";
import { branchesOf, fetch, make, pull, push, remotesOf, remove, switchTo, type Branch } from "../branches.ts";
import { commitsFrom, hasCommit, short } from "../log.ts";
import { showOutcome, type Outcome } from "../outcome.ts";
import { chosen, type Repository } from "../repository.ts";
import { statusOf, type Status } from "../status.ts";
import { sayWork, workIn, type Work } from "../under-way.ts";
import { say } from "../words.ts";
import { showHistory } from "./history.ts";

interface State {
    /** A bare repository has none, as it has no files. */
    status?: Status;
    branches: Branch[];
    remotes: string[];
    work?: Work;
}

export async function branches({ items, ...page }: Call): Promise<void> {
    const { repository } = await chosen(items);
    let state = await read(repository);
    let picked: Branch | undefined;
    let outcome: Outcome | undefined;

    /**
     * What a button does: its work, and then the page says what came of it and how all is now. The work is for the branch
     * that is ticked when the button is pressed, which can be another one than a moment before.
     */
    const does = (work: (filled: Filled) => Promise<Outcome>) => async (filled: Filled) => {
        outcome = await work(filled);
        state = await read(repository);
        const [ticked]: (Branch | undefined)[] = filled.picked;
        picked = state.branches.find(({ name }) => name === ticked?.name);
        page.show(view);
    };
    const uses: ListOptions<Branch> = {
        change: ([branch]) => void (picked = branch),
        open({ name, hash }) {
            const title = say("History of “{name}”", { name });
            return showHistory(page, { title, repository, commits: commitsFrom(repository, hash), back });
        },
        menu: [
            {
                label: say("Switch to it"),
                icon: "git-branch",
                when: ({ isCurrent }) => state.status && !isCurrent,
                press: (branch, filled) => does(() => switchTo(page, repository, branch))(filled),
            },
            {
                label: say("Delete"),
                icon: "trash",
                danger: true,
                when: ({ isHere, isCurrent }) => state.status && isHere && !isCurrent,
                press: (branch, filled) => does(() => remove(repository, branch))(filled),
            },
        ],
    };
    const view = () => {
        const { status, branches, remotes } = state;
        const other = picked?.isCurrent ? undefined : picked;
        return ui.page(
            say("Branches"),
            outcome && showOutcome(outcome),
            aboutHead(state),
            table(branches, picked, uses),
            remotes.length > 0 && [
                ui.button(
                    say("Fetch"),
                    does(() => fetch(page, repository)),
                ),
                status?.upstream &&
                    ui.button(
                        say("Pull"),
                        does(() => pull(page, repository)),
                    ),
                status?.branch &&
                    ui.button(
                        say("Push"),
                        does(() => push(page, repository, status, remotes)),
                    ),
            ],
            status && [
                ui.button(say("New branch…"), () => page.show(newBranch)),
                other?.isHere &&
                    ui.button(
                        say("Delete"),
                        does(({ picked: [branch = other] }) => remove(repository, branch)),
                    ),
                other &&
                    ui.button(
                        say("Switch to it"),
                        does(({ picked: [branch = other] }) => switchTo(page, repository, branch)),
                        { main: true },
                    ),
            ],
        );
    };
    const newBranch = () => {
        const here = state.status?.branch ?? say("the commit that is checked out");
        const starts = [{ value: "HEAD", label: here }];
        if (picked && !picked.isCurrent) starts.push({ value: picked.path, label: picked.name });
        return ui.page(
            say("New branch"),
            ui.input(say("Name"), "", { id: "name", placeholder: "fix/parser" }),
            starts.length > 1 && ui.choice(say("Begins at"), "HEAD", starts, { id: "start" }),
            ui.button(say("Back"), back, { icon: "arrow-left", keys: "Escape" }),
            ui.button(
                say("Make it and switch to it"),
                does(({ fields: { name, start = "HEAD" } }) => make(repository, name, start)),
                { main: true },
            ),
        );
    };
    const back = () => page.show(view);
    page.show(view);
}

async function read(repository: Repository): Promise<State> {
    const status = repository.hasFiles ? await statusOf(repository.root) : undefined;
    const isBegun = status ? status.commit !== undefined : await hasCommit(repository);
    const [branches, remotes, work] = await Promise.all([
        branchesOf(repository, isBegun),
        remotesOf(repository),
        status && workIn(repository.root, status),
    ]);
    return { status, branches, remotes, work };
}

/** What is out of the ordinary with what is checked out. */
function aboutHead({ status, work }: State): Content {
    if (!status) return undefined;
    const { branch, commit } = status;
    return [
        work && ui.note(sayWork(work), "warn"),
        !commit &&
            ui.note(
                say("There is no commit yet. The first one begins the branch “{branch}”", { branch: branch ?? "" }),
            ),
        !branch &&
            !work &&
            commit &&
            ui.note(
                say(
                    "No branch is checked out: the folder has the files of commit {commit}. Switch to a branch, or make one that begins there",
                    {
                        commit: short(commit),
                    },
                ),
                "warn",
            ),
    ];
}

function table(branches: Branch[], picked: Branch | undefined, uses: ListOptions<Branch>): Block {
    return ui.table(
        [
            { title: say("Branch"), value: "name" },
            { title: say("State"), value: stateOf },
            { title: say("On the server"), value: against },
            { title: say("Last commit"), value: "title" },
            { title: say("By"), value: "who" },
            { title: say("When"), value: "when", kind: "date" },
        ],
        branches,
        {
            pick: "one",
            picked: picked && [picked],
            group: ({ isHere }) => (isHere ? say("On this PC") : say("Only on the server")),
            ...uses,
        },
    );
}

function stateOf({ isCurrent, isMerged }: Branch): Value {
    if (isCurrent) return { chip: say("current"), tone: "good" };
    return isMerged ? { chip: say("merged") } : null;
}

/** What is different between a branch and the one on the server that it follows. */
function against({ isHere, upstream, isGone, ahead, behind }: Branch): string {
    if (!isHere) return "";
    if (!upstream) return say("not there");
    if (isGone) return say("not there any more");
    if (ahead && behind) return say("{ahead} to push, {behind} to pull", { ahead, behind });
    if (ahead) return say("{n} to push", { n: ahead });
    return behind ? say("{n} to pull", { n: behind }) : say("the same");
}
