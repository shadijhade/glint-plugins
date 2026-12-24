// What stays between an agent's calls: which steps of the history are its own, what the person did meanwhile, and what
// it has to be told when it calls again. The pictures that it judges its work by are made here too.

import { hereIn, type Moment } from "../history.ts";
import { isSame, plain, styleOf, type Theme } from "../theme.ts";
import { drawingsIn, type Taken, taken } from "./changes.ts";
import type { Answer, Desk, Sides } from "./desk.ts";
import { namedBy } from "./names.ts";
import { quotedAll, type SideName, sideNamed, together } from "./said.ts";
import { drawingIn, sheetOf, type Shown, shownIn, type View } from "./window/index.ts";

/** The most bytes of the pictures in one answer: Glint takes 5 MB. */
const MOST_BYTES = 4_800_000;

/** What an agent is to look at: a look on one of its sides, or one of its drawings by itself. */
export type Sight = { readonly side: SideName; readonly view: View } | { readonly drawing: string };

/** The header over the files of a small window, and where there is little room for it. */
export const headOn = (side: SideName): Sight[] => [
    { side, view: "head" },
    { side, view: "narrow" },
];

export class Bench {
    readonly desk: Desk;
    /** The moments of the history that the agent has made. */
    readonly #own = new Set<number>();
    /** The moment that there was at the end of its last call. */
    #left?: Moment;
    /** What the person has said after a tool had stopped waiting for it. */
    readonly #late: string[] = [];

    constructor(desk: Desk) {
        this.desk = desk;
    }

    /** The side that the person sees. */
    get side(): SideName {
        return sideNamed(this.desk.work.isDark);
    }

    /** Has the agent hear `text` with its next answer. */
    tell(text: string): void {
        this.#late.push(text);
    }

    /** What happened since the agent's last call. */
    async news(): Promise<string> {
        await this.desk.work.catchUp();
        return together(...this.#late.splice(0), this.#meanwhile());
    }

    /** What there is now is what the agent knows of from here on. */
    leaves(): void {
        this.#left = hereIn(this.desk.work.history);
    }

    #meanwhile(): string {
        const { history } = this.desk.work;
        const [left, here] = [this.#left, hereIn(history)];
        if (!left) return "";
        const steps: string[] = [];
        let at: Moment | undefined = here;
        while (at && at.id !== left.id) {
            steps.unshift(at.label);
            const { from }: Moment = at;
            at = history.moments.find(({ id }) => id === from);
        }
        const keep = "That is what they want: keep it, and go on from there.";
        if (!at) return `The person has gone back to ${quotedAll([here.label])} meanwhile. ${keep}`;
        if (steps.length > 0)
            return `The person has changed the look themselves meanwhile: ${quotedAll(steps)}. ${keep}`;
        if (!isSame(left.theme, here.theme)) return `The person has changed something themselves meanwhile. ${keep}`;
        return left.isDark === here.isDark ? "" : `The person looks at the ${this.side} side now.`;
    }

    /** Changes the look, as a step with a name that the person reads. Says whether anything is otherwise now. */
    async change(step: string, make: (theme: Theme) => Theme, isDark?: boolean): Promise<boolean> {
        const { work } = this.desk;
        const before = work.history.here;
        await work.change(step, make, { isDark });
        const { id, label } = hereIn(work.history);
        // What the person has pressed at the same moment is a step of theirs.
        if (id === before || label !== step) return false;
        this.#own.add(id);
        return true;
    }

    /** Takes back so many steps of the agent's own, from the last one on. Gives their names. */
    async undo(steps: number): Promise<string[]> {
        const { work } = this.desk;
        const undone: string[] = [];
        let at = hereIn(work.history);
        while (undone.length < steps && at.from !== undefined && this.#own.has(at.id)) {
            undone.push(at.label);
            at = hereIn({ ...work.history, here: at.from });
        }
        if (undone.length > 0) await work.goTo(at.id);
        return undone;
    }

    /**
     * What becomes of `changes` to the look that there is, or to Glint as it comes if the look is to be made `anew`.
     * Their drawings are as Glint reads them.
     */
    async takes(changes: Record<string, unknown>, anew = false): Promise<Taken> {
        const { theme } = this.desk.work;
        // What is behind the window is the person's choice, as long as the look says nothing of it.
        const blank = { ...plain(), backdrop: theme.backdrop };
        const drawings = drawingsIn(changes);
        const read = Object.keys(drawings).length > 0 ? await this.drawn(drawings) : {};
        const all = taken(changes, anew ? blank : theme, read);
        return anew ? { ...all, into: () => all.into(blank) } : all;
    }

    /** Those of `drawings` that Glint can draw, each as Glint has it once it has read it. */
    async drawn(drawings: Readonly<Record<string, string>>): Promise<Record<string, string>> {
        const theme = { glint: "theme", version: 1, name: "Drawings", style: { drawings } };
        try {
            return styleOf(await this.desk.read(JSON.stringify(theme))).drawings ?? {};
        } catch {
            return {};
        }
    }

    /** An answer with pictures of what there is to see in `theme`, or in the look that there is now. */
    async shows(text: string, sights: readonly Sight[], theme?: Theme): Promise<Answer> {
        const { desk } = this;
        const shown = theme ?? desk.work.theme;
        const sides: Sides = theme ? await desk.sidesOf(theme) : desk.work.sides;
        const all = sights.map((sight) => pictureOf(shown, sides, sight));
        const hinted = [...new Set(all.flatMap(({ hinted }) => hinted))];
        const isLess =
            hinted.length > 0 && `In the picture only, and not in Glint, this is just hinted at: ${hinted.join("; ")}.`;
        return await this.#seen(together(text, isLess), all);
    }

    /** An answer with a few looks on one picture, each on one of its sides, with its number and its name. */
    async compares(text: string, looks: readonly Theme[], isDark: boolean): Promise<Answer> {
        const seen = await Promise.all(looks.map((theme) => this.desk.sidesOf(theme)));
        const all = looks.map((theme, at) => ({ theme, isDark, seen: seen[at][isDark ? "dark" : "light"] }));
        return await this.#seen(text, [sheetOf(all)]);
    }

    /** `text` with its pictures. Without them it is still worth hearing, as what it tells of is done. */
    async #seen(text: string, all: readonly Shown[]): Promise<Answer> {
        try {
            return { text, pictures: await this.#pictured(all) };
        } catch {
            return { text: together(text, "There is no picture this time, as Glint couldn't make it.") };
        }
    }

    /** Pictures as PNG, smaller where all of them would be too many bytes. */
    async #pictured(all: readonly Shown[], scale = 1): Promise<Uint8Array[]> {
        const pictures = await Promise.all(all.map((one) => this.desk.png(scaled(one, scale))));
        const bytes = pictures.reduce((sum, { length }) => sum + length, 0);
        return bytes <= MOST_BYTES || scale < 0.4 ? pictures : this.#pictured(all, scale * 0.75);
    }
}

function pictureOf(theme: Theme, sides: Sides, sight: Sight): Shown {
    if ("drawing" in sight) return drawingIn(theme, sides, sight.drawing, namedBy(sight.drawing));
    return shownIn(theme, sight.side === "dark", sides[sight.side], sight.view);
}

/** The same picture with fewer pixels. */
const scaled = ({ svg, wide, high }: Shown, scale: number): string =>
    scale === 1
        ? svg
        : svg.replace(
              /width="\d+" height="\d+"/,
              `width="${Math.round(wide * scale)}" height="${Math.round(high * scale)}"`,
          );
