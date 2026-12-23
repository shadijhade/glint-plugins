// What the person fills in about a server, and the server that it makes.

import type { S3, Server, Sftp, WebDav } from "../server.ts";
import { isHost } from "../sftp/ssh.ts";
import { say } from "../words.ts";

/** What stands on the page, for all kinds of servers at once. So nothing is lost when somebody tries another kind. */
export interface Draft {
    kind: Server["access"]["kind"];
    name: string;
    user: string;
    /** The password, or the secret key. */
    secret: string;

    host: string;
    port: number | null;
    keyFile: string;
    folder: string;

    address: string;

    keyId: string;
    bucket: string;
    region: string;
    isOneBucket: boolean;
}

const EMPTY: Draft = {
    kind: "sftp",
    name: "",
    user: "",
    secret: "",
    host: "",
    port: null,
    keyFile: "",
    folder: "",
    address: "",
    keyId: "",
    bucket: "",
    region: "",
    isOneBucket: true,
};

/** What is on the page at first: nothing, or the server as it is. Its password isn't shown. */
export const draftOf = (server?: Server): Draft => ({ ...EMPTY, ...server?.access, name: server?.name ?? "" });

/** The server with this `id` that the draft makes. It throws what is missing or wrong. */
export function serverOf(draft: Draft, id: string): Server {
    const access = { sftp, webdav, s3 }[draft.kind](draft);
    const name =
        "host" in access ? access.host : ("bucket" in access && access.bucket) || new URL(access.address).hostname;
    return { id, name: draft.name.trim() || name, access };
}

/**
 * Whether the password of a server may go to the one that is on the page now. A WebDAV server can get it as it is, so it
 * goes to no other one. An S3 service never sees the secret key.
 */
export function isFor(draft: Draft, { access }: Server): boolean {
    if (access.kind !== "webdav") return access.kind === draft.kind;
    const whole = withScheme(draft.address);
    return draft.kind === "webdav" && URL.canParse(whole) && new URL(whole).origin === new URL(access.address).origin;
}

function sftp(draft: Draft): Sftp {
    const typed = draft.host.trim();
    if (!typed) throw new Error(say("Fill in the server's name or address"));
    // Many know a server as `me@example.com`, or by its whole address.
    const whole = /^s(?:ftp|sh):\/\//i.test(typed) ? typed : `sftp://${typed}`;
    const isWhole = whole === typed || typed.includes("@");
    const parts = isWhole && URL.canParse(whole) ? new URL(whole) : undefined;
    const host = parts ? parts.hostname : typed;
    if (!isHost(host)) throw new Error(say("“{address}” isn't the name of a server", { address: typed }));
    return {
        kind: "sftp",
        host,
        port: parts?.port ? Number(parts.port) : draft.port,
        user: decoded(parts?.username ?? "") || draft.user.trim(),
        keyFile: draft.keyFile.trim().replace(/^"(.*)"$/, "$1"),
        folder: draft.folder.trim() || decoded(parts?.pathname ?? "").replace(/\/$/, ""),
    };
}

/** A part of an address as a person writes it, who may have a `%` in it that stands for itself. */
function decoded(part: string): string {
    return part.replace(/(?:%[\da-f]{2})+/gi, (codes) => {
        try {
            return decodeURIComponent(codes);
        } catch {
            return codes;
        }
    });
}

function webdav(draft: Draft): WebDav {
    const { origin, pathname } = webAddress(draft.address);
    return { kind: "webdav", address: `${origin}${pathname.replace(/\/*$/, "/")}`, user: draft.user.trim() };
}

function s3(draft: Draft): S3 {
    const { origin, pathname, hostname } = webAddress(draft.address);
    // Cloudflare shows the address of a bucket with its name behind it, and Amazon with its name before it.
    const inPath = decoded(pathname).split("/")[1];
    const inHost = /^(.+)\.s3[.-]/.exec(hostname)?.[1];
    const bucket = draft.bucket.trim() || inPath || inHost || "";
    return {
        kind: "s3",
        address: origin,
        region: draft.region.trim(),
        bucket,
        isOneBucket: isInHost(hostname, bucket) && draft.isOneBucket,
        keyId: draft.keyId.trim(),
    };
}

const isInHost = (host: string, bucket: string) => bucket !== "" && host.startsWith(`${bucket}.`);

/** Whether the address begins with the name of the bucket. Mostly it is that of the bucket alone then. */
export function namesBucket({ address, bucket }: Draft): boolean {
    const whole = withScheme(address);
    return URL.canParse(whole) && isInHost(new URL(whole).hostname, bucket.trim());
}

/** An address as the person means it, though they leave out how it begins. */
function withScheme(address: string): string {
    const typed = address.trim().replace(/^(?:web)?dav(s?):\/\//i, "http$1://");
    return /^\w+:\/\//.test(typed) ? typed : `https://${typed}`;
}

function webAddress(address: string): URL {
    if (!address.trim()) throw new Error(say("Fill in the address of the server"));
    const whole = withScheme(address);
    const url = URL.canParse(whole) ? new URL(whole) : undefined;
    if (!url || !/^https?:$/.test(url.protocol)) {
        throw new Error(say("“{address}” isn't the address of a server", { address: address.trim() }));
    }
    if (url.username || url.password)
        throw new Error(say("Fill in the user and the password below, not in the address"));
    return url;
}
