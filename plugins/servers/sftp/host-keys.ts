// The keys by which servers prove who they are, once the person has agreed to them. Only their fingerprints are kept.

import { store } from "glint";
import type { Sftp } from "../server.ts";

const nameOf = ({ host, port }: Sftp) => (port === null ? host : `${host}:${port}`);

async function agreed(): Promise<Record<string, string>> {
    return (await store.get("host keys")) ?? {};
}

/** The key that the person has agreed to for a server: `SHA256:…`. */
export const agreedKeyOf = async (server: Sftp): Promise<string | undefined> => (await agreed())[nameOf(server)];

/** Keeps the `key` of a server, or forgets the one that was kept. */
export async function agreeTo(server: Sftp, key: string | null): Promise<void> {
    const { [nameOf(server)]: _, ...others } = await agreed();
    await store.set("host keys", key === null ? others : { ...others, [nameOf(server)]: key });
}
