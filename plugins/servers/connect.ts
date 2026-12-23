// Opens servers, and keeps the connections to those that were used last, for as long as the page is there.

import { servers } from "glint";
import type { Behind } from "./behind.ts";
import { davOf } from "./dav/dav.ts";
import { stoppable } from "./parallel.ts";
import type { Remote } from "./remote.ts";
import { s3Of } from "./s3/s3.ts";
import { secretOf, type Server } from "./server.ts";
import { filesOf } from "./sftp/files.ts";
import { sessionTo } from "./sftp/ssh.ts";
import { say } from "./words.ts";

export interface Connections {
    /** A server, for what the person can stop with `signal`. A connection that has broken off is made anew. */
    to(server: Server, signal: AbortSignal): Promise<Remote>;
    /** Connects to a server as it was filled in just now, with a `secret` that isn't kept yet. */
    renew(server: Server, secret: string): Promise<void>;
    end(server: Server): void;
}

/** A server that is connected. */
interface Opened {
    files(signal: AbortSignal): Remote;
    isOpen(): boolean;
    close(): void;
}

/** How many servers stay connected. Each `ssh` is a program, and Glint runs only a few at once for one plugin. */
const MOST = 2;

/** The connections of a page. Whatever has to be tidied up on a server is done `behind` it. */
export function connections(behind: Behind): Connections {
    /** What is open, by the servers' ids. The one that was used last comes last. */
    const all = new Map<string, Opened>();
    /** Is there once nothing is tidied up any more on a server, by the servers' ids. */
    const tidied = new Map<string, Promise<unknown>>();

    async function begin(server: Server, secret: string): Promise<Opened> {
        const { id } = server;
        end(id);
        const [oldest] = all.keys();
        if (all.size === MOST) end(oldest);
        const opened = await open(server, secret, (work) => {
            const done = behind(work);
            tidied.set(id, Promise.all([tidied.get(id), done]));
            return done;
        });
        all.set(id, opened);
        return opened;
    }

    function end(id: string) {
        const opened = all.get(id);
        all.delete(id);
        // What is tidied up there still needs the connection.
        void Promise.resolve(tidied.get(id)).then(() => opened?.close());
    }

    return {
        async to(server, signal) {
            const { id } = server;
            const known = all.get(id);
            const opened = known?.isOpen() ? known : await begin(server, await secretOf(server));
            all.delete(id);
            all.set(id, opened);
            const remote = opened.files(signal);
            // What was cut off is taken away first. Otherwise that could hit what is sent anew by the same name.
            await stoppable(Promise.resolve(tidied.get(id)), signal);
            await remote.sweep?.();
            return remote;
        },
        renew: async (server, secret) => void (await begin(server, secret)),
        end: ({ id }) => end(id),
    };
}

async function open({ id, access }: Server, secret: string, behind: Behind): Promise<Opened> {
    if (access.kind === "sftp") {
        const session = await sessionTo(access);
        return { ...session, files: (signal) => filesOf(session, { id, folder: access.folder, signal, behind }) };
    }
    await getLeave(access.address);
    const remote = access.kind === "webdav" ? davOf(access, secret, behind) : s3Of(id, access, secret, behind);
    // Each request is a connection of its own, so there is none to lose.
    return { files: () => remote, isOpen: () => true, close() {} };
}

/** Asks the person whether this plugin may reach the server, unless they have said so already. */
async function getLeave(address: string): Promise<void> {
    const { origin, host } = new URL(address);
    if ((await servers.all()).includes(origin) || (await servers.add(origin))) return;
    throw new Error(say("You didn't let the plugin reach {host}", { host }));
}
