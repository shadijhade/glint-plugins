// The servers that the person has added. Their passwords and keys are among the secrets, and all else is in the store.

import { secrets, servers, store } from "glint";
import { forgetLeftovers } from "./leftovers.ts";

export interface Server {
    id: string;
    name: string;
    access: Access;
}

/** How a server is reached. */
export type Access = Sftp | WebDav | S3;

/** What `ssh` needs to know. All but the host can be empty: then it is what the person's SSH settings say. */
export interface Sftp {
    kind: "sftp";
    /** Its name or address, or what it is called in those settings. */
    host: string;
    port: number | null;
    user: string;
    /** Where the file with the key is. */
    keyFile: string;
    /** The folder to begin in. */
    folder: string;
}

export interface WebDav {
    kind: "webdav";
    /** The address of a folder. It ends with a `/`. */
    address: string;
    user: string;
}

export interface S3 {
    kind: "s3";
    address: string;
    /** Empty when it is the one that the address names, or that the service says. */
    region: string;
    /** The only bucket to open. Without one, all of them are listed. */
    bucket: string;
    /** Whether the address has the bucket's name in it: `https://photos.s3.eu-central-1.amazonaws.com`. */
    isOneBucket: boolean;
    /** The ID of the key. Without one, only what everybody may see can be opened. */
    keyId: string;
}

export const KINDS = { sftp: "SFTP", webdav: "WebDAV", s3: "S3" };

/** The address as the person knows it. */
export function addressOf({ access }: Server): string {
    if (access.kind !== "sftp") return access.address;
    const { user, host, port } = access;
    return `${user && `${user}@`}${host}${port === null ? "" : `:${port}`}`;
}

const nameOfSecret = ({ id }: Server) => `server ${id}`;

export async function allServers(): Promise<Server[]> {
    return (await store.get("servers")) ?? [];
}

/** The password or the secret key of a server, if it has one. */
export const secretOf = async (server: Server) => (await secrets.get(nameOfSecret(server))) ?? "";

/** Keeps a server, in place of the one with the same id if there is one. */
export async function keep(server: Server, secret: string): Promise<void> {
    const all = await allServers();
    const at = all.findIndex(({ id }) => id === server.id);
    all.splice(at < 0 ? all.length : at, at < 0 ? 0 : 1, server);
    await secrets.set(nameOfSecret(server), secret || null);
    await store.set("servers", all);
}

/** Forgets a server with all that was kept of it. */
export async function forget(server: Server): Promise<void> {
    const others = (await allServers()).filter(({ id }) => id !== server.id);
    await store.set("servers", others);
    await secrets.set(nameOfSecret(server), null);
    await forgetLeftovers(server.id);
    const origin = originOf(server);
    if (origin && !others.some((other) => originOf(other) === origin)) await servers.forget(origin);
}

/** What the person let the plugin reach for a server. There is no such thing for `ssh`. */
const originOf = ({ access }: Server) => (access.kind === "sftp" ? undefined : new URL(access.address).origin);
