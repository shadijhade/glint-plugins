// What the look says of itself once it is a theme: its name, who made it, a line about it, its tags, and the side that it
// is made for. All pages that save it or give it to others have it from here.

import { looks, store, type Theme } from "glint";
import { madeFor } from "../making/fits.ts";
import { isSame, type Seen, textOfLook } from "../making/theme.ts";
import { namesFor } from "./names.ts";
import type { Work } from "./work.ts";

/** The key under which the name of the person is kept for their next theme. */
const AUTHOR = "author";

/** How many letters a name can have that gets a number behind it: Glint takes 40 in all. */
const STEM = 36;

/** What there is to say of a theme beside its look. */
export interface Words {
    readonly name: string;
    readonly author: string;
    readonly about: string;
    readonly tags: readonly string[];
    readonly side: "light" | "dark" | "both";
}

/** A theme of somebody else that the look began as. */
export interface Origin {
    readonly name: string;
    readonly author: string;
}

const NOTHING: Words = { name: "", author: "", about: "", tags: [], side: "both" };

/** All that is in the file of `theme`, as one text. */
const textOf = (theme: Theme): string => {
    const { name, author = "", about = "", tags = [] } = theme;
    return JSON.stringify([name, author, about, tags, textOfLook(theme)]);
};

/** `saved` as it is on the window of `theme`: one that says nothing of what is behind it leaves that as it is. */
const on = (saved: Theme, { backdrop }: Theme): Theme => ({ ...saved, backdrop: saved.backdrop ?? backdrop });

/** The side that `theme` says it is made for. */
const sideOf = ({ mode }: Theme): Words["side"] => (mode === "light" || mode === "dark" ? mode : "both");

const isCalled = (theme: Theme, name: string): boolean => theme.name.toLowerCase() === name.trim().toLowerCase();

export class Said {
    /** The theme of somebody else that the look was before it was changed. */
    origin?: Origin;
    /** The names of the themes that the gallery has, as far as Glint knows them. */
    taken: readonly string[] = [];
    readonly #work: Work;
    /** What the person has said, by the name that the look came with. */
    readonly #own = new Map<string, Partial<Words>>();
    /** What the looks began as that were saved, by their names. */
    readonly #origins = new Map<string, Origin>();
    /** What there is to say as long as they have said nothing. */
    #usual = NOTHING;
    /** The name that was thought up for a look when it was first seen here. */
    #named?: { look: string; first: string };
    /** Names that nobody has seen yet, and the look that they are for. */
    #names: string[] = [];
    #look?: string;
    #saved: readonly Theme[] = [];
    /** What was saved last. */
    #kept?: string;

    constructor(work: Work) {
        this.#work = work;
    }

    get words(): Words {
        return { ...this.#usual, ...this.#own.get(this.#work.theme.name) };
    }

    /** The look with all that is said of it: as it is saved, and as others get it. */
    get theme(): Theme {
        const { name, author, about, tags, side } = this.words;
        const said = { name: name.trim(), author: author.trim(), about: about.trim(), tags: [...tags] };
        return { ...this.#work.theme, ...said, ...(side !== "both" && { mode: side }) };
    }

    /** The side that is shown where there is room for one only, the colors of it, and those of the other one. */
    get shown(): { isDark: boolean; seen: Seen; other: Seen } {
        const { side } = this.words;
        const { light, dark } = this.#work.sides;
        const isDark = side === "both" ? this.#work.isDark : side === "dark";
        return isDark ? { isDark, seen: dark, other: light } : { isDark, seen: light, other: dark };
    }

    /** The saved theme that has its name. */
    get namesake(): Theme | undefined {
        return this.#saved.find((theme) => isCalled(theme, this.words.name));
    }

    /** Whether it is saved just as it is. */
    get isSaved(): boolean {
        const [now, saved] = [textOf(this.theme), this.namesake];
        return saved !== undefined && (now === this.#kept || now === textOf(on(saved, this.theme)));
    }

    /** Gets ready what there is to say of the look that there is now. */
    async opens(): Promise<void> {
        const [saved, shared, own] = await Promise.all([looks.saved(), looks.shared(), store.get<string>(AUTHOR)]);
        this.#saved = saved;
        this.taken = shared.map(({ name }) => name);
        this.origin = undefined;
        const { theme, sides } = this.#work;
        const { name, author = "", about = "", tags = [] } = theme;
        // A look can come with the name of before it was saved, as a child of the garden does that is taken again.
        const isIt = (one: Theme) => isSame({ ...on(one, theme), mode: undefined }, theme);
        const same = saved.find((one) => one.name === name && isIt(one)) ?? saved.find(isIt);
        if (same) {
            const { name, author = "", about = "", tags = [] } = same;
            this.#usual = { name, author, about, tags, side: sideOf(same) };
            this.origin = this.#origins.get(name);
            return;
        }
        const before = saved.find((one) => name && isCalled(one, name));
        const side = before ? sideOf(before) : (madeFor(theme, sides) ?? "both");
        this.#usual = { name, author: author || (own ?? ""), about, tags, side };
        if (author && author !== own) {
            this.origin = { name, author };
            this.#usual = { ...this.#usual, author: own ?? "", about: "" };
        }
        if (this.origin || !name) this.#usual = { ...this.#usual, name: await this.#firstName() };
        this.origin ??= this.#origins.get(name);
    }

    /** The person says something else of it. */
    async say(words: Partial<Words>): Promise<void> {
        this.#own.set(this.#work.theme.name, { ...this.#own.get(this.#work.theme.name), ...words });
        if (words.author !== undefined) await store.set(AUTHOR, words.author.trim());
    }

    /** Thinks of another name. */
    async rename(): Promise<void> {
        await this.say({ name: await this.#another() });
    }

    async save(): Promise<void> {
        const { theme, words } = this;
        const { author, about, tags } = theme;
        const name = await looks.save(theme, { over: true });
        if (this.origin) this.#origins.set(name, this.origin);
        // The look is that theme from now on. What is begun after it has a name of its own.
        this.#own.delete(this.#work.theme.name);
        this.#work.call({ name, author, about, tags });
        this.#usual = { ...words, name };
        this.#saved = await looks.saved();
        this.#kept = textOf(this.theme);
    }

    /** Saves it beside the theme that has its name already, with a number behind its own. */
    async saveBeside(): Promise<void> {
        const name = this.words.name.trim();
        // The number of a copy makes way for the next one. One that the person gave, as in "Route 66", stays.
        const before = name.replace(/ \d+$/, "");
        const isCopy = this.#saved.some((theme) => isCalled(theme, before));
        const stem = [...(isCopy ? before : name)].slice(0, STEM).join("").trim();
        let number = 2;
        while (this.#saved.some((theme) => isCalled(theme, `${stem} ${number}`))) number += 1;
        await this.say({ name: `${stem} ${number}` });
        await this.save();
    }

    /** The name that was thought up first for the look that there is. It stays the same as long as the look does. */
    async #firstName(): Promise<string> {
        const look = textOfLook(this.#work.theme);
        if (this.#named?.look !== look) this.#named = { look, first: await this.#another() };
        return this.#named.first;
    }

    /** A name for the look that there is, which no saved theme has. */
    async #another(): Promise<string> {
        const isFree = (name: string) => !this.#saved.some((theme) => isCalled(theme, name));
        const look = textOfLook(this.#work.theme);
        if (this.#names.length === 0 || this.#look !== look) {
            this.#names = (await namesFor(this.#work)).filter(isFree);
            this.#look = look;
        }
        return this.#names.pop() ?? this.words.name;
    }
}
