// The servers that the person has in their settings for SSH: https://man.openbsd.org/ssh_config.

import { itemsAt } from "glint";
import { isHost } from "./ssh.ts";

/** What those settings call them. A pattern for several isn't one of them. */
export async function hostsInSettings(): Promise<string[]> {
    const [file] = await itemsAt("%USERPROFILE%/.ssh/config");
    // They are only suggested. So nothing else waits for them when the file can't be read, or is a link to elsewhere.
    const text = await file?.text().catch(() => "");
    const lines = text?.split(/\r?\n/) ?? [];
    const names = lines.flatMap((line) => /^\s*Host(?:\s*=\s*|\s+)([^#]*)/i.exec(line)?.[1].trim().split(/\s+/) ?? []);
    return [...new Set(names)].filter(isHost);
}
