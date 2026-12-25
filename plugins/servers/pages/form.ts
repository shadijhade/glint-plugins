// The page on which a server is added or changed.

import { ui, type Content, type InputOptions, type Page } from "glint";
import { KINDS, secretOf, type Server } from "../server.ts";
import { say } from "../words.ts";
import type { Desk } from "./desk.ts";
import { draftOf, isFor, namesBucket, serverOf, type Draft } from "./draft.ts";
import type { Door } from "./list.ts";

/** Those parts of a draft that are a line of text. */
type Line = { [Key in keyof Draft]: string extends Draft[Key] ? Key : never }[keyof Draft];

/** The page for a new server, or for one that is there already. */
export function form(desk: Desk, door: Door, old?: Server): () => Page {
    const draft = draftOf(old);
    const id = old?.id ?? crypto.randomUUID();
    let hasFailed = false;

    /** The password that was typed, or the one that was there before when nothing was. */
    async function secret(): Promise<string> {
        if (draft.secret || old?.access.kind !== draft.kind) return draft.secret;
        const before = await secretOf(old);
        if (isFor(draft, old)) return before;
        if (before && draft.user.trim()) {
            throw new Error(say("Fill in the password again. The one from before was for another server"));
        }
        return "";
    }

    async function open(signal: AbortSignal) {
        const server = serverOf(draft, id);
        hasFailed = true;
        await door.enter(server, signal, await secret());
    }

    return () =>
        ui.page(
            old ? say("Change “{name}”", { name: old.name }) : say("Add a server"),
            ui.choice(say("Kind"), draft.kind, choices, { change: (kind) => void (draft.kind = kind) }),
            FIELDS[draft.kind](draft, old),
            line(draft, "name", say("Name in the list"), { hint: say("Empty: the one that it has itself") }),
            ui.button(old ? say("Save") : say("Add"), ({ signal }) => open(signal), { main: true }),
            // It can be out of reach just now.
            hasFailed && ui.button(say("Keep it anyway"), async () => door.keeps(serverOf(draft, id), await secret())),
            ui.button(say("Cancel"), desk.goBack, { keys: "Escape" }),
        );
}

const choices = [
    { value: "sftp", label: KINDS.sftp },
    { value: "webdav", label: KINDS.webdav },
    { value: "s3", label: KINDS.s3 },
] as const;

const FIELDS: Record<Draft["kind"], (draft: Draft, old?: Server) => Content> = { sftp, webdav, s3 };

/** A line to fill in, which goes into the draft. */
const line = (draft: Draft, key: Line, label: string, options?: InputOptions) =>
    ui.input(label, draft[key], { id: key, change: (text) => void (draft[key] = text), ...options });

const secretLine = (draft: Draft, label: string, old?: Server, options?: InputOptions) =>
    ui.secret(label, draft.secret, {
        id: "secret",
        change: (text) => void (draft.secret = text),
        placeholder: old && isFor(draft, old) ? say("Stays as it is while this is empty") : undefined,
        ...options,
    });

function sftp(draft: Draft): Content {
    return [
        ui.text(say("For Linux servers, web space and a NAS. Windows' own ssh signs in with your key.")),
        line(draft, "host", say("Server"), { placeholder: "me@example.com" }),
        line(draft, "user", say("User"), { hint: say("Empty: as your SSH settings say, or as you are called here") }),
        ui.number(say("Port"), draft.port, {
            id: "port",
            min: 1,
            max: 65535,
            hint: say("Empty: 22, or as your SSH settings say"),
            change: (port) => void (draft.port = port),
        }),
        line(draft, "keyFile", say("Key file"), {
            hint: say("Empty: the keys in your folder .ssh, and those of ssh-agent"),
        }),
        line(draft, "folder", say("Folder to begin in"), { hint: say("Empty: your home folder") }),
        ui.text(
            say(
                "It takes a key, not a password. If you have none yet, run `ssh-keygen` in a terminal. Then add the line in `.ssh\\id_ed25519.pub` to `~/.ssh/authorized_keys` on the server. A key with a passphrase has to be in ssh-agent: `ssh-add`.",
            ),
        ),
    ];
}

function webdav(draft: Draft, old?: Server): Content {
    return [
        ui.text(say("For Nextcloud, ownCloud, a NAS and other web servers.")),
        line(draft, "address", say("Address"), {
            placeholder: "https://cloud.example.com/remote.php/dav/files/me/",
            hint: say("Nextcloud shows it in “Files”, under its settings at the bottom left"),
        }),
        warning(draft),
        line(draft, "user", say("User")),
        secretLine(draft, say("Password"), old, {
            hint: say("With a second factor, make an app password in the settings of your account there"),
        }),
    ];
}

function s3(draft: Draft, old?: Server): Content {
    return [
        ui.text(say("For Amazon S3, Cloudflare R2, Backblaze B2, MinIO and all that speak like them.")),
        line(draft, "address", say("Address"), {
            placeholder: "https://s3.eu-central-1.amazonaws.com",
            hint: say("Often called the endpoint. Amazon's has your region in it, and Cloudflare's your account"),
        }),
        warning(draft),
        line(draft, "keyId", say("Key ID"), { hint: say("Empty: only what everybody may see") }),
        secretLine(draft, say("Secret key"), old),
        line(draft, "bucket", say("Bucket"), { hint: say("Empty: all that the key can list") }),
        namesBucket(draft) &&
            ui.switch(say("The address is that of this bucket alone"), draft.isOneBucket, {
                id: "isOneBucket",
                change: (is) => void (draft.isOneBucket = is),
            }),
        line(draft, "region", say("Region"), { hint: say("Empty: the one in the address, or what the service says") }),
    ];
}

const warning = ({ address }: Draft) =>
    /^\s*(?:http|(?:web)?dav):/i.test(address) &&
    ui.note(
        say("With http, others in the same network can read what is sent. Use https where the server has it"),
        "warn",
    );
