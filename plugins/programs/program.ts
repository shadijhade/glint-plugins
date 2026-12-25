// What a program is here, and what winget and Scoop both do with one.

import type { About } from "./about.ts";

/** A program, as winget or Scoop has it. */
export interface Program {
    manager: "winget" | "scoop";
    /** What it is called there. */
    id: string;
    name: string;
    /** The version on this PC, or the one that can be installed. It is empty when nobody knows it. */
    version: string;
    /** winget's source or Scoop's bucket. It is empty when that isn't said. */
    source: string;
    /** The version that it can be updated to. */
    newer?: string;
    /** Whether it brings its updates itself, so that nobody has to do this here. */
    updatesItself?: boolean;
    /** Whether Scoop has it for all who use this PC, and not for this person alone. */
    isForAll?: boolean;
    /** Whether winget has more than one version of it on this PC. */
    isTwice?: boolean;
}

/** What a manager says of this PC. */
export interface Known {
    /** What is there. Those with a `newer` version can be updated. */
    programs: Program[];
    /** Why newer versions can be missing, if they can. */
    doubt?: string;
    /** Whether it writes so little of long names that nobody could use them. The programs with those are missing. */
    isCut?: boolean;
    /** What went wrong, when it could say only a part of what it knows. */
    trouble?: string;
}

/** What came of an update, an installation or a removal. */
export interface Outcome {
    isDone: boolean;
    /** What else there is to say: why it failed, or what the person still has to do. */
    text: string;
    /** Whether the program has terms that the person has to agree to first. They are among what was written. */
    hasTerms?: boolean;
}

/** winget or Scoop: what it knows, and what it can be told to do. */
export interface Manager {
    /** What it is called on a page. */
    readonly title: string;
    look(): Promise<Known>;
    /** Looks for programs that can be installed. */
    find(words: string): Promise<Program[]>;
    about(program: Program): Promise<About>;
    /** The arguments that have it update, install or remove a program. */
    update(program: Program): string[];
    install(program: Program): string[];
    remove(program: Program): string[];
    /** Runs it with such arguments, for what is called `name`. `heard` gets each line that it writes. */
    does(args: string[], heard: (line: string) => void, name: string): Promise<Outcome & { lines: string[] }>;
}

/** Whether it came here in another way. winget has only the name for it that Windows has. */
export const isElsewhere = ({ id }: Program) => /^(?:ARP|MSIX)\\/.test(id);

/** What tells a program from all others. */
export const keyOf = ({ manager, id }: Program) => `${manager} ${id}`;
