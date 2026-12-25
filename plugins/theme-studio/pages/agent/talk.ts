// What the person and an agent have said to each other, and what the agent has done to the look: all that a page shows
// of its work.

import type { Shown } from "../../making/agent.ts";

/** The longest that is shown of something that an agent says at once. */
const LONGEST = 3_000;

/** How much there is to see at most of what was said and done. */
export const PARTS = 40;

/** What one of them has said, and what was done after that. */
export interface Part {
    /** The person's words. */
    readonly wish?: string;
    /** The agent's, in Markdown. */
    readonly says?: string;
    readonly deeds: readonly string[];
}

/** What is kept of a talk until the studio is opened the next time: all but the pictures, which the agent has seen. */
export interface Kept extends Pick<Talk, "name" | "agent" | "before" | "after" | "parts" | "id" | "isDone"> {
    /** Whether the agent was at work then. */
    readonly isCut: boolean;
}

export class Talk {
    /** What the agent is called. */
    readonly name: string;
    /** What Glint knows it by, if Glint has started it. */
    readonly agent?: string;
    /** The moment of the history with the look that there was before. */
    readonly before: number;
    /** The moment that the person left as they took all of it back. */
    after?: number;
    /** From the oldest to the newest. */
    parts: readonly Part[] = [];
    /** What the person has shown it. */
    pictures: readonly Shown[] = [];
    /** What it does just now. */
    now?: string;
    /** What it has looked at last: a drawing of its own, or the window. */
    sees?: Uint8Array;
    isAtWork = true;
    /** Whether nothing more comes of it until the person asks for something. */
    isOver = false;
    /** Whether the look is as the agent wants to have it, and has its name. */
    isDone = false;
    /** The id of the conversation, by which it goes on with that. */
    id?: string;

    constructor(name: string, before: number, agent?: string) {
        this.name = name;
        this.before = before;
        this.agent = agent;
    }

    /** One that was kept. Its agent does nothing more by itself. */
    static again({ name, before, agent, isCut: _isCut, ...more }: Kept): Talk {
        const talk = Object.assign(new Talk(name, before, agent), more);
        talk.end();
        return talk;
    }

    get kept(): Kept {
        const { name, agent, before, after, parts, id, isDone, isAtWork } = this;
        return { name, agent, before, after, parts: parts.slice(-PARTS), id, isDone, isCut: isAtWork };
    }

    /** What the person has written to it so far. */
    get wishes(): string[] {
        return this.parts.flatMap(({ wish }) => wish ?? []);
    }

    /** It gets to work. */
    begin(): void {
        this.isAtWork = true;
        this.isOver = false;
        this.isDone = false;
    }

    /** It does nothing more. */
    end(): void {
        this.isAtWork = false;
        this.isOver = true;
        this.now = undefined;
        this.sees = undefined;
    }

    /** The person says something to it, and can show it something with that. */
    hears(wish: string, pictures: readonly Shown[] = []): void {
        this.parts = [...this.parts, { wish, deeds: [] }];
        this.pictures = [...this.pictures, ...pictures];
    }

    /** It says something. What it ends with is mostly what it said last to that wish, and stands here once. */
    says(text: string): void {
        const says = text.trim().slice(0, LONGEST);
        const last = this.parts.findLast((part) => part.says || part.wish)?.says;
        if (says && says !== last) this.parts = [...this.parts, { says, deeds: [] }];
    }

    /** Something was done. The same twice in a row stands here once. */
    does(deed: string): void {
        const { deeds, ...said } = this.parts.at(-1) ?? { deeds: [] };
        if (deeds.at(-1) !== deed) this.parts = [...this.parts.slice(0, -1), { ...said, deeds: [...deeds, deed] }];
    }
}
