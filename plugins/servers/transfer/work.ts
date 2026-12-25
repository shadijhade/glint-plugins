// Brings files to a server or from there, several at once, and knows what is still to be done when that ends early.

import { format, type Showing } from "glint";
import { inParallel } from "../parallel.ts";
import { Gone, reasonOf } from "../reasons.ts";
import type { Done, Remote } from "../remote.ts";
import { say } from "../words.ts";

/** How many files are on their way at once. */
const AT_ONCE = 4;

/** How often the page says how far all is, in milliseconds. */
const OFTEN = 100;

/** A file that is to be brought somewhere, or a folder that is to be made. */
export interface Job {
    /** Its name with those of the folders: `photos/2026/cat.jpg`. */
    name: string;
    isFolder: boolean;
    /** How many bytes it has, if the server says that. */
    size?: number;
    does(remote: Remote, sent: Done): Promise<unknown>;
    isDone?: boolean;
    /** Why it failed the last time. */
    trouble?: string;
}

export const filesIn = (jobs: readonly Job[]) => jobs.filter(({ isFolder }) => !isFolder);

/** Stands for a folder that lies elsewhere. It could lead back to where it is, so nobody follows it. */
export const linkJob = (name: string): Job => ({
    name,
    isFolder: false,
    size: 0,
    does: async () => {
        throw new Error(say("It is a link to another folder. Choose that one itself"));
    },
});

/** Does what is left of the `jobs`. One that fails keeps its reason, and the others go on, unless the server is gone. */
export async function work(jobs: readonly Job[], remote: Remote, progress: Showing["progress"]): Promise<void> {
    const left = jobs.filter(({ isDone }) => !isDone);
    const all = left.reduce((sum, { size = 0 }) => sum + size, 0);
    /** Whether that is all. It isn't once a file comes whose size nobody said. */
    let isAll = true;
    let done = 0;
    let said = 0;

    async function tell(name: string) {
        if (Date.now() - said < OFTEN) return;
        said = Date.now();
        const values = { done: format.size(done), all: format.size(all), name };
        await (isAll ? progress(done, all, say("{done} of {all}: {name}", values)) : progress(name));
    }

    await inParallel(left, AT_ONCE, async (job) => {
        let sent = 0;
        job.trouble = undefined;
        try {
            await job.does(remote, async (count) => {
                sent += count;
                done += count;
                isAll &&= job.size !== undefined;
                await tell(job.name);
            });
            job.isDone = true;
        } catch (error) {
            job.trouble = reasonOf(error);
            if (error instanceof Gone) throw error;
        }
        // One that failed is over, too.
        done += (job.size ?? sent) - sent;
    });
}
