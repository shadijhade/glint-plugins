// The list of servers, from which all other pages are opened.

import { ui, type Filled, type Page } from "glint";
import { KINDS, addressOf, allServers, forget, keep, type Server } from "../server.ts";
import { agreeTo } from "../sftp/host-keys.ts";
import { hostsInSettings } from "../sftp/settings.ts";
import { UnknownKey } from "../sftp/ssh.ts";
import { say } from "../words.ts";
import type { Desk } from "./desk.ts";
import { folderOn, type Folder } from "./folder.ts";
import { form } from "./form.ts";
import { trust } from "./trust.ts";

/** What the pages before a server can do. */
export interface Door {
    /** Opens a server. One with a `secret` was filled in just now, and is kept once it has opened. */
    enter(server: Server, signal: AbortSignal, secret?: string): Promise<void>;
    /** Keeps a server without opening it, and goes back to the list. */
    keeps(server: Server, secret: string): Promise<void>;
}

/** The page with the list. The `title` says what it is for, and `page` makes that of a folder on the server. */
export async function serverList(desk: Desk, title: string, page: (folder: Folder) => () => Page): Promise<() => Page> {
    const suggested = (await hostsInSettings()).map(suggestion);
    let own = await allServers();
    let chosen: Server | undefined;

    async function keeps(server: Server, secret: string) {
        await keep(server, secret);
        own = await allServers();
        chosen = server;
        desk.goHome();
    }

    async function enter(server: Server, signal: AbortSignal, secret?: string) {
        try {
            if (secret !== undefined) await desk.connections.renew(server, secret);
            const folder = await folderOn(desk, server, signal);
            if (secret !== undefined) await keeps(server, secret);
            desk.turnTo(page(folder));
        } catch (error) {
            desk.connections.end(server);
            const { access } = server;
            if (!(error instanceof UnknownKey) || access.kind !== "sftp") throw error;
            const agree = async (signal: AbortSignal) => {
                await agreeTo(access, error.key);
                await enter(server, signal, secret);
            };
            desk.turnTo(trust(desk, server, error, agree));
        }
    }

    async function removes(server: Server) {
        desk.connections.end(server);
        await forget(server);
        own = await allServers();
        desk.goHome();
    }

    const isOwn = (server: Server) => own.some(({ id }) => id === server.id);
    const change = (server: Server) => desk.turnTo(form(desk, { enter, keeps }, server));
    const remove = (server: Server) => desk.turnTo(removal(desk, server, () => removes(server)));
    return () => {
        const all = [...own, ...suggested.filter((server) => !isOwn(server))];
        const picked = () => all.find(({ id }) => id === chosen?.id);
        /** Does something with the one that is picked then. The page with the button can be from before that. */
        const withPicked =
            (work: (server: Server, signal: AbortSignal) => unknown) =>
            ({ signal }: Filled) => {
                const server = picked();
                return server && work(server, signal);
            };
        const server = picked();
        return ui.page(
            title,
            all.length
                ? ui.table<Server>(
                      [
                          { title: say("Name"), value: "name" },
                          { title: say("Kind"), value: ({ access }) => KINDS[access.kind] },
                          { title: say("Address"), value: addressOf },
                      ],
                      all,
                      {
                          pick: "one",
                          picked: server ? [server] : [],
                          change: ([picked]) => void (chosen = picked),
                          group: (server) => (isOwn(server) ? say("Your servers") : say("In your SSH settings")),
                          open: (server, { signal }) => enter(server, signal),
                          menu: [
                              {
                                  label: say("Open"),
                                  press: (server, { signal }) => enter(server, signal),
                                  icon: "folder-open",
                              },
                              { label: say("Change…"), press: change, icon: "pencil" },
                              { label: say("Remove…"), press: remove, icon: "trash", danger: true, when: isOwn },
                          ],
                      },
                  )
                : ui.text(say("There is no server yet. Add one with SFTP, WebDAV or S3 to see its files here.")),
            ui.button(say("Open"), withPicked(enter), { main: true, off: !server }),
            ui.button(say("Add a server…"), () => desk.turnTo(form(desk, { enter, keeps })), { icon: "plus" }),
            ui.button(say("Change…"), withPicked(change), { off: !server, icon: "pencil" }),
            ui.button(
                say("Remove…"),
                withPicked((server) => isOwn(server) && remove(server)),
                { off: !server || !isOwn(server), icon: "trash" },
            ),
        );
    };
}

/** A server from the person's SSH settings, which they can open without adding it. */
const suggestion = (host: string): Server => ({
    id: `ssh ${host}`,
    name: host,
    access: { kind: "sftp", host, port: null, user: "", keyFile: "", folder: "" },
});

function removal(desk: Desk, { name }: Server, remove: () => Promise<void>): () => Page {
    return () =>
        ui.page(
            say("Remove “{name}”?", { name }),
            ui.text(say("It goes from this list, with its password or key. On the server itself nothing changes.")),
            ui.button(say("Remove"), remove, { danger: true, icon: "trash" }),
            ui.button(say("Cancel"), desk.goBack, { keys: "Escape" }),
        );
}
