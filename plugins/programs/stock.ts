// What is on this PC, as far as winget and Scoop have said it by now.

import { managers } from "./managers.ts";
import { keyOf, type Known, type Program } from "./program.ts";
import { NotStarted } from "./terminal.ts";
import { WantsAgreement } from "./winget.ts";

/** What one of the two has said. */
export interface Heard extends Known {
    /** Whether it is asked at this moment. */
    isAsked: boolean;
    /** Whether it isn't on this PC. */
    isMissing: boolean;
    /** Why it said nothing, or not all. */
    trouble: string;
    /** The terms that it wants the person to agree to first. */
    terms: string;
}

export interface Stock {
    winget: Heard;
    scoop: Heard;
    /** Whether one of them is asked at this moment. */
    isAsked(): boolean;
    /** Whether all is known: each that is on this PC has said what it knows, without a doubt, and there is one. */
    isKnown(): boolean;
    /** All programs that are known, by their names. */
    programs(): Program[];
    /** The program as it is on this PC, if it is there. */
    here(program: Program): Program | undefined;
    /** Asks both anew. */
    look(): Promise<void>;
}

const NAMES = ["winget", "scoop"] as const;

const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

/** The programs on this PC. `changed` is called whenever more of them are known. */
export function stockOf(changed: () => void): Stock {
    const heard = { winget: nothing(), scoop: nothing() };

    async function ask(name: Program["manager"]) {
        const has = heard[name];
        has.isAsked = true;
        changed();
        try {
            Object.assign(has, nothing(), await managers[name].look());
        } catch (error) {
            if (error instanceof NotStarted) has.isMissing = true;
            else if (error instanceof WantsAgreement) has.terms = error.terms;
            else if (error instanceof Error && error.constructor === Error) has.trouble = error.message;
            else throw error;
            has.isAsked = false;
        }
        changed();
    }

    const both = [heard.winget, heard.scoop];
    const programs = () => both.flatMap(({ programs }) => programs);
    return {
        ...heard,
        isAsked: () => both.some(({ isAsked }) => isAsked),
        isKnown() {
            const here = both.filter(({ isMissing }) => !isMissing);
            const hasSaidAll = ({ isAsked, doubt, trouble, terms }: Heard) => !(isAsked || doubt || trouble || terms);
            return here.length > 0 && here.every(hasSaidAll);
        },
        programs: () => programs().sort((one, other) => byName.compare(one.name, other.name)),
        here(program) {
            const same = programs().filter((other) => keyOf(other) === keyOf(program));
            // It can be here in two versions.
            return same.find(({ version }) => version === program.version) ?? same[0];
        },
        look: async () => void (await Promise.all(NAMES.map(ask))),
    };
}

function nothing(): Heard {
    return { programs: [], doubt: "", isCut: false, isAsked: false, isMissing: false, trouble: "", terms: "" };
}
