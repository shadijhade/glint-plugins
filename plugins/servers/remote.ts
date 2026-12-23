// What a server is for the pages, whatever language it speaks.

import type { Item } from "glint";

/** A file or a folder on a server. */
export interface Entry {
    name: string;
    /** Where it is, in the server's own words. Nobody else understands them. */
    path: string;
    isFolder: boolean;
    /** Whether it leads to something elsewhere on the server. */
    isLink?: boolean;
    size?: number;
    modified?: Date;
}

/** A folder on the way to another one. The first one has no name of its own. */
export type Step = Pick<Entry, "name" | "path">;

/** Hears how many bytes or files more are done, so that a page can say how far all is. */
export type Done = (count: number) => Promise<void>;

/** A server that somebody is connected to. */
export interface Remote {
    /** The way to the folder in which the person begins, from the server's first folder on. */
    start(): Promise<Step[]>;
    /** What is in the folder at `path`, as many of them at once as the server says. */
    list(path: string): AsyncIterable<Entry[]>;
    /** The bytes of a file, or only the first `length` of them. */
    read(file: Entry, length?: number): AsyncIterable<Uint8Array>;
    /** Writes `file` to `path`: over what is there, or where nothing was yet when it `isNew`. */
    write(path: string, file: Item, sent: Done, isNew: boolean): Promise<void>;
    makeFolder(path: string): Promise<void>;
    /** Whether a folder has to be made before something goes into it. */
    needsFolders: boolean;
    /** Gives it another name in the same folder. Where all in it has to be copied for that, `moved` hears of each file. */
    rename(entry: Entry, name: string, moved: Done): Promise<void>;
    /** Removes a file or a folder. */
    remove(entry: Entry): Promise<void>;
    /** Whether a folder is removed with all that is in it. Elsewhere it has to be empty. */
    removesWhole: boolean;
    /** Whether something can be made, renamed and removed in the folder at `path`. A list of buckets is only to look at. */
    canChange(path: string): boolean;
    /** The path of what is in the folder at `path` by this `name`, or will be. */
    childOf(path: string, name: string, isFolder: boolean): string;
    /** What gives the address of a file, where servers of this kind have one. */
    linkTo?(file: Entry, seconds: number): Promise<string>;
    /** Takes away what transfers have left there that were cut off. */
    sweep?(): Promise<void>;
}
