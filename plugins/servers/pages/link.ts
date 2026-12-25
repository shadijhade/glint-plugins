// The address of a file on a server, for somebody else.

import { ui } from "glint";
import type { Entry } from "../remote.ts";
import { say } from "../words.ts";
import type { Desk } from "./desk.ts";
import type { Folder } from "./folder.ts";

const HOUR = 60 * 60;

/** Copies the address of a file, or first asks how long it is to hold when anybody can open it. */
export async function link(desk: Desk, { server }: Folder, file: Entry, signal: AbortSignal): Promise<void> {
    async function copy(seconds: number, signal: AbortSignal) {
        const remote = await desk.connections.to(server, signal);
        const address = await remote.linkTo?.(file, seconds);
        if (address) await desk.copy(address);
    }

    if (server.access.kind === "webdav") {
        await copy(0, signal);
        desk.notify(say("The link is copied. Whoever opens it has to sign in"));
        return;
    }

    let seconds = 24 * HOUR;
    const times = [
        { value: HOUR, label: say("1 hour") },
        { value: 24 * HOUR, label: say("1 day") },
        { value: 7 * 24 * HOUR, label: say("7 days") },
    ];
    desk.turnTo(() =>
        ui.page(
            say("A link to “{name}”", { name: file.name }),
            ui.text(say("Whoever has it can download the file without a key, until the time is over.")),
            ui.choice(say("It holds for"), seconds, times, { change: (to) => void (seconds = to) }),
            ui.button(
                say("Copy"),
                async ({ signal }) => {
                    await copy(seconds, signal);
                    desk.goBack();
                    desk.notify(say("The link is copied"));
                },
                { main: true, icon: "copy" },
            ),
            ui.button(say("Cancel"), desk.goBack, { keys: "Escape" }),
        ),
    );
}
