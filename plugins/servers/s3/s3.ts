// A service that speaks S3: https://docs.aws.amazon.com/AmazonS3/latest/API/. A path here is the name of a bucket and a key,
// as `photos/2026/cat.jpg`, or only the key where the address is that of one bucket. S3 has no folders, only keys that begin
// alike. The path of one ends with a `/`.

import type { Item } from "glint";
import type { Behind } from "../behind.ts";
import { leftoversOn } from "../leftovers.ts";
import { inParallel } from "../parallel.ts";
import { SaidNo, taken } from "../reasons.ts";
import type { Done, Entry, Remote } from "../remote.ts";
import type { S3 } from "../server.ts";
import { bytesOf } from "../web.ts";
import { say } from "../words.ts";
import { childrenOf, textAt, type Element } from "../xml.ts";
import { askerOf, encodedPath } from "./ask.ts";
import { newFilesOn, type Write } from "./new.ts";
import { PART, dropParts, sendParts } from "./parts.ts";
import { Refusal, throwIfRefused, xmlIn } from "./refusal.ts";
import { typeOf } from "./types.ts";

/** The most bytes that the service copies at once. */
const MOST_COPIED = 5 * 2 ** 30;

/** How many files are copied or removed at once. */
const AT_ONCE = 8;

/** The buckets of the server with this `id`, or the one that `access` names. */
export function s3Of(id: string, access: S3, secret: string, behind: Behind): Remote {
    const { bucket, isOneBucket } = access;
    const asker = askerOf(access, secret);
    const { ask, does } = asker;
    const left = leftoversOn(id, (what) => dropParts(asker, what), behind);
    const newFiles = newFilesOn(asker, firstAt);

    /** What is below the folder at `path`: what is right in it, or with `isDeep` each file whose key begins so. */
    async function* below(path: string, isDeep = false) {
        const cut = isOneBucket ? 0 : path.indexOf("/") + 1;
        const query: Record<string, string> = { "list-type": "2", "encoding-type": "url", prefix: path.slice(cut) };
        if (!isDeep) query.delimiter = "/";
        let rest: Record<string, string> | undefined = {};
        while (rest) {
            const found = await listAt(path.slice(0, cut).replace("/", ""), { ...query, ...rest });
            const all = entriesIn(found, path, path.slice(0, cut));
            // Many programs make an empty file for a folder, which has its path as a key.
            yield isDeep ? all : all.filter((entry) => entry.path !== path);
            rest = restOf(found);
        }
    }

    async function* buckets() {
        const found = await listAt("").catch((error) => {
            const isClosed = error instanceof Refusal && error.code === "AccessDenied";
            throw isClosed ? new Error(say("This key can't list the buckets. Fill in the name of yours")) : error;
        });
        if (found.name === "ListBucketResult") {
            throw new Error(say("This is the address of one bucket. Fill in its name, too"));
        }
        // A service can leave out all of `Buckets` when there is none.
        const all = childrenOf(found, "Buckets").flatMap((list) => childrenOf(list, "Bucket"));
        yield all.map((bucket) => {
            const name = textAt(bucket, "Name");
            return { name, path: `${name}/`, isFolder: true, modified: new Date(textAt(bucket, "CreationDate")) };
        });
    }

    /** The list that the service gives of what is at `path`. */
    async function listAt(path: string, query?: Record<string, string>): Promise<Element> {
        const answer = await ask("GET", path, { query });
        const list = xmlIn(await answer.text());
        if (!list?.name.startsWith("List")) throw new Error(say("This address doesn't speak S3"));
        return list;
    }

    async function write(path: string, file: Item, sent: Done, isNew: boolean) {
        const type = typeOf(file);
        if (file.size > PART) {
            await sendParts(asker, path, file, { type, left, sent, newFiles: isNew ? newFiles : undefined });
            return;
        }
        const body = await file.bytes();
        const put: Write = (headers) => does("PUT", path, { headers: { "content-type": type, ...headers }, body });
        if (isNew) {
            // What is there already can be the file itself, from an earlier time whose answer never came.
            const isThere = (await newFiles.put(path, put)) || (await newFiles.has(path, file));
            if (!isThere) throw new SaidNo(taken());
        } else {
            await put();
        }
        await sent(file.size);
    }

    /** The file at `path`, or the first of all that is in a folder. */
    async function firstAt(path: string): Promise<Entry | undefined> {
        const { value: [first] = [] } = await below(path, true).next();
        // A key that only begins so comes after the file itself.
        return path.endsWith("/") || first?.path === path ? first : undefined;
    }

    /** S3 can't rename. So all is copied, and the old ones are removed once that is done. */
    async function rename(entry: Entry, name: string, moved: Done) {
        const { path, isFolder } = entry;
        const to = childOf(path.replace(/[^/]*\/?$/, ""), name, isFolder);
        if (await firstAt(to)) throw new Error(taken());
        const files = isFolder ? (await Array.fromAsync(below(path, true))).flat() : [entry];
        if (files.some(({ size = 0 }) => size > MOST_COPIED)) {
            throw new Error(say("S3 gives no other name to a file of more than 5 GB"));
        }
        const copies: string[] = [];
        await inParallel(files, AT_ONCE, async (file) => {
            const from = `/${isOneBucket ? `${bucket}/` : ""}${encodedPath(file.path)}`;
            const headers = { "x-amz-copy-source": from };
            const copy = to + file.path.slice(path.length);
            copies.push(copy);
            await throwIfRefused(await ask("PUT", copy, { headers }));
            await moved(1);
        }).catch((error) => {
            // All are still there by their old name. The copies would only be in the way of the next time.
            void behind(() => inParallel(copies, AT_ONCE, (copy) => does("DELETE", copy)));
            throw error;
        });
        await inParallel(files, AT_ONCE, (file) => does("DELETE", file.path));
    }

    return {
        start: async () => [{ name: "", path: bucket && !isOneBucket ? `${bucket}/` : "" }],
        list: (path) => (path === "" && !isOneBucket ? buckets() : below(path)),
        read: (file, length) => bytesOf(ask, file, length),
        write,
        makeFolder: (path) => does("PUT", path),
        needsFolders: false,
        rename,
        remove: ({ path }) => does("DELETE", path),
        removesWhole: false,
        canChange: (path) => path !== "" || isOneBucket,
        childOf,
        linkTo: ({ path }, seconds) => asker.openTo(path, seconds),
        sweep: left.sweep,
    };
}

const childOf = (path: string, name: string, isFolder: boolean) => `${path}${name}${isFolder ? "/" : ""}`;

/** Reads the keys in a list. They are written as in an address if the service can that. */
function keysOf(list: Element): (of: Element | undefined, name: string) => string {
    const isEncoded = textAt(list, "EncodingType") === "url";
    return (of, name) => {
        // A space at its end is a part of it, too.
        const key = (of && childrenOf(of, name)[0]?.text) ?? "";
        return isEncoded ? decodeURIComponent(key.replaceAll("+", " ")) : key;
    };
}

/** How to ask for the rest of a list, if there is more. An older service only knows how to go on after a key. */
function restOf(list: Element): Record<string, string> | undefined {
    const token = textAt(list, "NextContinuationToken");
    if (token) return { "continuation-token": token };
    if (textAt(list, "IsTruncated") !== "true") return undefined;
    const keyIn = keysOf(list);
    const marker = keyIn(list, "NextMarker") || keyIn(childrenOf(list, "Contents").at(-1), "Key");
    return marker ? { marker } : undefined;
}

/** What a service says is below `path`. The keys are without their `bucket`. */
function entriesIn(found: Element, path: string, bucket: string): Entry[] {
    const keyIn = keysOf(found);
    const pathIn = (of: Element, name: string) => bucket + keyIn(of, name);
    const folders = childrenOf(found, "CommonPrefixes").map((folder): Entry => {
        const at = pathIn(folder, "Prefix");
        // A key can have two `/` in a row, and the folder between them no name.
        return { name: at.slice(path.length, -1) || "/", path: at, isFolder: true };
    });
    const files = childrenOf(found, "Contents").map((file): Entry => {
        const at = pathIn(file, "Key");
        const size = textAt(file, "Size");
        return {
            name: at.slice(path.length),
            path: at,
            isFolder: false,
            size: size ? Number(size) : undefined,
            modified: new Date(textAt(file, "LastModified")),
        };
    });
    return [...folders, ...files];
}
