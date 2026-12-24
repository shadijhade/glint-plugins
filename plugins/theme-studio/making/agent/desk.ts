// What an agent's tools have before them: the look that is being made, and what of Glint they need for it. The page
// gives it to them, and a test can do so too.

import type { History } from "../history.ts";
import type { Main } from "../photo.ts";
import type { Seen, Theme } from "../theme.ts";

/** All colors of both sides of a theme, as they are seen. */
export interface Sides {
    readonly light: Seen;
    readonly dark: Seen;
}

/** The look that is being made: that much of the studio's own `Work` as the tools need. */
export interface Hands {
    readonly theme: Theme;
    readonly isDark: boolean;
    readonly sides: Sides;
    readonly history: History;
    /** Takes in what the person has changed with Glint's own options. */
    catchUp(): Promise<void>;
    change(label: string, make: (theme: Theme) => Theme, how?: { isDark?: boolean }): Promise<void>;
    turn(isDark: boolean): Promise<void>;
    call(words: Pick<Theme, "name" | "author" | "about" | "tags">): void;
    goTo(id: number): Promise<void>;
}

/** A look that the person can have, and what it is called. */
export interface Look {
    readonly name: string;
    readonly theme: Theme;
    /** The side that it is meant for, if it is for one of them more than for the other. */
    readonly isDark?: boolean;
}

/** What the person says to a few looks: which of them they took, and what they wrote. */
export interface Reply {
    readonly look?: string;
    readonly words?: string;
}

/** What Glint is asked for when it is to think up looks. */
export interface Wanted {
    readonly count: number;
    readonly seed: number;
    readonly isDark: boolean;
    readonly words?: string;
    readonly colors?: string[];
}

/** A picture that the person shows the agent. */
export interface Shown {
    readonly name: string;
    /** As a JPEG. */
    readonly data: Uint8Array;
    readonly colors: readonly Main[];
}

/** A picture as pixels, each of them four bytes: red, green, blue and how solid it is. */
export interface Pixels {
    readonly data: ArrayLike<number>;
    readonly width: number;
    readonly height: number;
}

export interface Desk {
    readonly work: Hands;
    /** What the person shows the agent, from the first to the last. */
    pictures(): readonly Shown[];
    /** All colors of a theme, also those that Glint works out. */
    sidesOf(theme: Theme): Promise<Sides>;
    /** What Glint reads in a theme's file. What it can't take isn't in it. */
    read(text: string): Promise<Theme>;
    /** Themes that Glint thinks up. */
    ideas(wanted: Wanted): Promise<Theme[]>;
    /** A drawing as a PNG. */
    png(svg: string): Promise<Uint8Array>;
    /** A drawing as pixels. */
    pixels(svg: string): Promise<Pixels>;
    /**
     * Shows the person a few looks. The one that they take is put on, as a step of theirs. This says what they did as
     * soon as they did something, whenever that is.
     */
    asks(question: string, looks: readonly Look[]): Promise<Reply>;
    /** Hears that the look is as the agent wants to have it, and has its name. */
    done(): void;
    /** What the person reads, in their language. */
    say(text: string): string;
}

/** What a tool says to the agent, with pictures (PNG or JPEG) for it to look at. */
export interface Answer {
    readonly text: string;
    readonly pictures?: readonly Uint8Array[];
}

/** Something that an agent can do to the look. It is what Glint's module calls an `AgentTool`. */
export interface Tool {
    readonly name: string;
    readonly about: string;
    readonly takes?: Record<string, unknown>;
    readonly reads?: boolean;
    does(input: any, call: { signal: AbortSignal }): Promise<Answer>;
}
