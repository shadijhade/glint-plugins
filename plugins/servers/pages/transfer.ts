// Does what there is to do for a transfer, and shows what is left of it when it ends early.

import { ui, type Page } from "glint";
import { say } from "../words.ts";
import type { Server } from "../server.ts";
import { filesIn, work, type Job } from "../transfer/work.ts";
import type { Desk } from "./desk.ts";

export interface Transfer {
    server: Server;
    jobs: readonly Job[];
    /** What comes when all is done. */
    after(): unknown;
}

/** Does all `jobs`. When some are left, because they failed or the person stopped it, a page says so and can go on. */
export async function transfer(desk: Desk, { server, jobs, after }: Transfer, signal: AbortSignal): Promise<void> {
    const isLeft = () => jobs.some(({ isDone }) => !isDone);
    try {
        await work(jobs, await desk.connections.to(server, signal), desk.progress);
    } finally {
        if (isLeft()) desk.turnTo(rest(desk, { server, jobs, after }));
    }
    if (!isLeft()) await after();
}

function rest(desk: Desk, whole: Transfer): () => Page {
    const { jobs } = whole;
    const files = filesIn(jobs);
    const done = files.filter(({ isDone }) => isDone);
    const failed = jobs.filter(({ trouble }) => trouble);
    return () =>
        ui.page(
            say("Not all is there yet"),
            ui.text(say("Files that are done: {n} of {all}.", { n: done.length, all: files.length })),
            failed.length > 0 &&
                ui.table<Job>(
                    [
                        { title: say("Name"), value: "name" },
                        { title: say("What is wrong"), value: "trouble" },
                    ],
                    failed,
                ),
            ui.button(
                say("Try the rest again"),
                async ({ signal }) => {
                    desk.goBack();
                    await transfer(desk, whole, signal);
                },
                { main: true },
            ),
            ui.button(say("Back"), desk.goBack, { icon: "arrow-left", keys: "Escape" }),
        );
}
