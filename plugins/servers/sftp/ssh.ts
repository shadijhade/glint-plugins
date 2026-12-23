// Reaches a server through Windows' own `ssh`, which has the keys of the person, their agent and their settings.

import { Exited, run } from "glint";
import { joined } from "../bytes.ts";
import { queue } from "../parallel.ts";
import type { Sftp } from "../server.ts";
import { say } from "../words.ts";
import { agreedKeyOf, agreeTo } from "./host-keys.ts";
import { sessionWith, type Session } from "./session.ts";

const OPTIONS = [
    // Nobody would see what it asks. So it fails instead, and says why.
    "BatchMode=yes",
    "LogLevel=ERROR",
    "ConnectTimeout=15",
    // After three times without an answer the server is gone.
    "ServerAliveInterval=10",
    "StrictHostKeyChecking=yes",
    "UpdateHostKeys=no",
    // What the person's settings may have for work in a terminal.
    "ClearAllForwardings=yes",
    "ForwardAgent=no",
    "PermitLocalCommand=no",
    "RemoteCommand=none",
    "RequestTTY=no",
];

/** The server shows a key that nobody has agreed to yet, or another one than before. */
export class UnknownKey extends Error {
    readonly key: string;
    readonly isChanged: boolean;

    constructor(key: string, isChanged: boolean) {
        super(isChanged ? say("The server shows another key than before") : say("This PC doesn't know the server yet"));
        this.key = key;
        this.isChanged = isChanged;
    }
}

/** What an `ssh` says that can't be told which key is the right one: one from before 2021, or that of Git. */
const CANNOT_KNOW = /KnownHostsCommand/i;

/** What `ssh` says when something is wrong, and what that means. The first one that fits counts. */
const MEANINGS: [RegExp, (server: Sftp) => string][] = [
    [/Identity file .* not accessible/, ({ keyFile }) => say("There is no key at {path}", { path: keyFile })],
    [
        /UNPROTECTED PRIVATE KEY FILE/,
        () => say("Others can read your key file, so ssh doesn't use it. Let nobody read it but yourself"),
    ],
    [
        /Permission denied \(|Too many authentication failures/,
        () =>
            say(
                "The server takes none of your keys. The public one has to stand in ~/.ssh/authorized_keys there. If yours has a passphrase, add it to ssh-agent first",
            ),
    ],
    [/Could not resolve hostname/, ({ host }) => say("There is no server called “{host}”", { host })],
    // Windows' own says nothing when the server refuses the connection.
    [/^$|Connection refused/, () => say("The server takes no SSH there. Is the port right?")],
    [/timed out|not responding/, () => say("The server doesn't answer")],
    [/subsystem request failed/, () => say("The server has no SFTP")],
    [
        CANNOT_KNOW,
        ({ host, port }) =>
            say(
                "This ssh can't be told the key of a server. Run “{command}” in a terminal once and say yes to the key, then try again here",
                { command: port === null ? `ssh ${host}` : `ssh -p ${port} ${host}` },
            ),
    ],
];

/** Whether `ssh` can be told to go there. What begins with a `-` it would take for an option. */
export const isHost = (host: string) => /^[a-z\d_[:][\w.:[\]-]*$/i.test(host);

/** Signs in to a server, and has it speak SFTP. */
export async function sessionTo(server: Sftp): Promise<Session> {
    const words = queue<Uint8Array>();
    return sessionWith({ heard: heard(server, inOne(words.waits())), says: words.add, end: words.end });
}

/** Has what was said in the meantime go in one, as each time costs. */
async function* inOne(said: AsyncIterable<Uint8Array[]>): AsyncIterable<Uint8Array> {
    for await (const words of said) yield joined(words);
}

async function* heard(server: Sftp, input: AsyncIterable<Uint8Array>): AsyncIterable<Uint8Array> {
    const args = argumentsFor(server, await agreedKeyOf(server));
    let hasSpoken = false;
    try {
        for await (const part of run("ssh", args, { input }).stream()) {
            hasSpoken = true;
            yield part;
        }
    } catch (error) {
        if (!(error instanceof Exited)) throw error;
        // Whatever `ssh` says after that means only that the server has hung up.
        if (hasSpoken) return;
        throw await failureOf(error.errors, server);
    }
}

/** What went wrong when `ssh` has ended before the server said anything, from the `errors` that it wrote. */
export async function failureOf(errors: string, server: Sftp): Promise<Error> {
    if (CANNOT_KNOW.test(errors)) {
        // From now on, its own list of servers counts.
        await agreeTo(server, null);
    } else if (errors.includes("Host key verification failed")) {
        const known = await agreedKeyOf(server);
        const isChanged = known !== undefined || errors.includes("IDENTIFICATION HAS CHANGED");
        return new UnknownKey(await keyShownTo(argumentsFor(server, known)), isChanged);
    }
    return new Error(reasonIn(errors, server));
}

/** What `ssh` is started with for a server, whose key is `known` when the person has agreed to one. */
export function argumentsFor({ host, port, user, keyFile }: Sftp, known?: string): string[] {
    return [
        ...OPTIONS.flatMap((option) => ["-o", option]),
        ...(known ? ["-o", knows(known)] : []),
        ...(port === null ? [] : ["-p", String(port)]),
        ...(user ? ["-l", user] : []),
        ...(keyFile ? ["-i", keyFile] : []),
        "-s",
        "--",
        host,
        "sftp",
    ];
}

/**
 * Has `ssh` know a server by its `key`. It takes known keys from files, or from a program that writes them. So Windows' own
 * shell says that the key which the server shows is known, if that is the one.
 */
const knows = (key: string) => `KnownHostsCommand=C:\\Windows\\System32\\cmd.exe /c if %f==${key} echo %H %t %K`;

function reasonIn(errors: string, server: Sftp): string {
    const said = errors.trim();
    const meaning = MEANINGS.find(([words]) => words.test(said))?.[1];
    const lines = said.split(/\r?\n/);
    // Of mistakes in the person's settings, the last line says only how many there are.
    const words = lines.find((line) => line.includes("Bad configuration option")) ?? lines.at(-1) ?? "";
    return meaning?.(server) ?? say("ssh can't connect: {words}", { words });
}

/** The key that a server shows, as `ssh` tells it on its way to the same failure. */
async function keyShownTo(args: string[]): Promise<string> {
    const { errors } = await run("ssh", ["-v", ...args], { codes: [255] });
    const key = /.*Server host key: \S+ (SHA256:[\w+/]+)/s.exec(errors)?.[1];
    if (!key) throw new Error(say("The server doesn't show its key"));
    return key;
}
