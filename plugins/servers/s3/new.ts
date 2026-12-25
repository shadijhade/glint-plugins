// Puts files on S3 where nothing is yet. Somebody else can have put one there since the folder was listed. A service
// writes over that without a word, unless a request has the condition that nothing may be there.

import type { Item } from "glint";
import { counted, sameIn } from "../bytes.ts";
import { SaidNo, taken } from "../reasons.ts";
import type { Done, Entry } from "../remote.ts";
import { bytesOf } from "../web.ts";
import type { Asker } from "./ask.ts";
import { Refusal } from "./refusal.ts";

/** Writes a file, by a request that has these headers too. */
export type Write = (headers?: Record<string, string>) => Promise<void>;

export interface NewFiles {
    /**
     * Has `write` put a file at `path`, unless something is there. Says whether it did. Where the service doesn't know
     * the condition, or with `looks`, this looks there itself before.
     */
    put(path: string, write: Write, looks?: boolean): Promise<boolean>;
    /** Whether all of `file` is at `path` already. That something else is there is an error. */
    has(path: string, file: Item, sent?: Done): Promise<boolean>;
}

/** What the answer is when a service doesn't know the condition, or when something on the way there took it out. */
const REFUSED = [400, 403, 501];

/** What passes, and has nothing to do with the condition: a slow line, or bytes that came to harm on their way. */
const PASSING = ["RequestTimeout", "IncompleteBody", "BadDigest", "XAmzContentSHA256Mismatch"];

/** The new files of a service. `fileAt` finds out what is at a path. */
export function newFilesOn({ ask }: Asker, fileAt: (path: string) => Promise<Entry | undefined>): NewFiles {
    let knowsCondition = true;

    /** What is at `path`, unless the key may list only whole folders. Then the condition has to do alone. */
    async function lookAt(path: string): Promise<Entry | undefined> {
        try {
            return await fileAt(path);
        } catch (error) {
            if (error instanceof Refusal && error.status === 403) return undefined;
            throw error;
        }
    }

    /** Whether `there` is the same as `file`. A key that can write may not be allowed to read. Then nobody knows. */
    async function isSame(there: Entry, file: Item, sent: Done): Promise<boolean> {
        if (there.size !== file.size) return false;
        try {
            return (await sameIn(file, counted(bytesOf(ask, there), sent))) === file.size;
        } catch (error) {
            if (error instanceof SaidNo) return false;
            throw error;
        }
    }

    return {
        async put(path, write, looks = !knowsCondition) {
            if (looks && (await lookAt(path))) return false;
            if (knowsCondition) {
                try {
                    await write({ "if-none-match": "*" });
                    return true;
                } catch (error) {
                    if (!(error instanceof Refusal)) throw error;
                    if (error.status === 412 || error.code === "PreconditionFailed") return false;
                    if (!REFUSED.includes(error.status) || PASSING.includes(error.code)) throw error;
                }
                if (await lookAt(path)) return false;
            }
            await write();
            // It was the condition, then. So the next files aren't sent twice. Where this looked before, that says
            // nothing: some services know the condition only for files in one piece.
            if (!looks) knowsCondition = false;
            return true;
        },
        async has(path, file, sent = async () => {}) {
            const there = await lookAt(path);
            if (there && !(await isSame(there, file, sent))) throw new SaidNo(taken());
            return there !== undefined;
        },
    };
}
