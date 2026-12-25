// The person's agents in the studio: who is here, what one of them was asked for, and what becomes of it. All of that
// goes on for as long as the studio is open, whichever of its pages is seen.

import { type Agent, agents, app, type Asked, type Item, looks, pictureOf } from "glint";
import { ABOUT, toolsFor, wishOf } from "../../making/agent.ts";
import type { Answer, Desk, Look, Reply, Shown, Tool } from "../../making/agent.ts";
import { deedOf } from "../../making/agent/deeds.ts";
import type { Way } from "../../making/agent/programs.ts";
import { sideNamed } from "../../making/agent/said.ts";
import { comesFrom } from "../../making/history.ts";
import { mainColors } from "../../making/photo.ts";
import { styleOf } from "../../making/theme.ts";
import { say } from "../../words.ts";
import type { Choice } from "../of-theme.ts";
import type { Studio } from "../studio.ts";
import { sidesOf } from "../work.ts";
import { leave, left } from "./left.ts";
import { isStop, Sight } from "./sight.ts";
import { Talk } from "./talk.ts";

/** After how long without a call an agent seems to have ended that the person has connected. */
const QUIET = 5 * 60_000;

/** How many pictures one can show with a wish, and how many an agent gets at once. */
const FEW = 4;

/** How large a picture is for an agent, and for its colors. */
const [LARGE, SMALL] = [1200, 160];

/** The tool with which an agent has the person choose. */
const ASKS = "let_them_choose";

/** What an agent hears that goes on though the person has stopped it. */
const HELD =
    "The person has pressed Stop, and nothing is changed. Use no more tools now. A button on the page of the Theme " +
    "Studio in Glint lets you go on: say so to them, and wait.";

/** What an agent has the person choose from. */
export interface Question {
    readonly text: string;
    readonly choices: readonly Choice[];
    /** What the person writes about it. */
    words: string;
    answer(reply: Reply): void;
}

export class Session {
    readonly #studio: Studio;
    readonly sight: Sight;
    #offered?: Promise<void>;
    /** The agents on this PC that Glint can start, the one that was asked last first. */
    found: readonly Agent[] = [];
    /** How any other gets here. It is known once the studio is open for agents. */
    way?: Way;
    /** What they are called that are here now. */
    here: readonly string[] = [];
    /** What the person is writing, and whom they have chosen for it. */
    wish = "";
    chosen?: string;
    /** How long it may take: a few minutes, or all the time that it needs. */
    time: "few" | "all" = "few";
    /** The pictures that they have brought for it, and those that go with it. */
    brought: readonly Shown[] = [];
    picked: readonly Shown[] = [];
    /** All that there is of the one that was at work last. */
    talk?: Talk;
    question?: Question;
    /** Why nothing has come of a wish. */
    trouble?: string;
    /** The one at work that Glint has started. */
    #asked?: Asked;
    /** What those are called that the person has stopped. */
    #held: readonly string[] = [];
    #quiet?: ReturnType<typeof setTimeout>;

    constructor(studio: Studio) {
        this.#studio = studio;
        this.sight = new Sight(studio);
        studio.given.signal.addEventListener("abort", () => {
            clearTimeout(this.#quiet);
            this.#keep();
        });
    }

    /** The agent that gets the next wish. */
    get agent(): Agent | undefined {
        return this.found.find(({ id }) => id === this.chosen) ?? this.found[0];
    }

    /** Whether the last one was stopped, and only the person can let it go on. */
    get isHeld(): boolean {
        return this.talk !== undefined && !this.talk.agent && this.#held.includes(this.talk.name);
    }

    /** Whether the look is the one that there was before the last agent. */
    get isBack(): boolean {
        return this.#studio.work.history.here === this.talk?.before;
    }

    /** Whether there is something to ask an agent for. */
    get hasWish(): boolean {
        return this.wish.trim() !== "" || this.picked.length > 0;
    }

    /** Whether one more picture can go with it. */
    get hasRoom(): boolean {
        return this.brought.length < FEW;
    }

    /** Takes these pictures along, as far as there is room. */
    async takes(items: readonly Item[]): Promise<void> {
        const read = items.slice(0, FEW - this.brought.length).map(async (item): Promise<Shown> => {
            const picture = item.picture();
            const pixels = await picture.fit(SMALL).pixels();
            return { name: item.name, data: await picture.fit(LARGE).encode("jpeg"), colors: mainColors(pixels) };
        });
        const all = await Promise.all(read);
        this.brought = [...this.brought, ...all];
        this.picked = [...this.picked, ...all];
    }

    /** Lets agents come, for as long as the studio is open. */
    offer(): Promise<void> {
        return (this.#offered ??= this.#offer());
    }

    /** Gets ready what there is to know about agents. While one is at work, nobody looks for another. */
    async open(): Promise<void> {
        if (this.talk?.isAtWork) return;
        await this.offer();
        this.found = await agents.found();
    }

    async #offer(): Promise<void> {
        await this.#recall();
        const tools = toolsFor(this.#desk()).map((tool) => ({
            ...tool,
            does: (input: any, call: { agent: string; signal: AbortSignal }) => this.#use(tool, input, call),
        }));
        const { here, ...way } = await agents.offer({ about: ABOUT, tools, changes: (here) => this.#meet(here) });
        this.here = here;
        this.way = way;
    }

    /** Has it all be there the next time that the studio is opened. */
    #keep(): void {
        leave({ wish: this.wish, talk: this.talk?.kept });
    }

    /** Goes on where the person was the last time, unless the window has a look by now that has nothing to do with it. */
    async #recall(): Promise<void> {
        const last = await left();
        if (!last) return;
        this.wish = last.wish;
        if (!last.talk || !comesFrom(this.#studio.work.history, last.talk.before)) return;
        const talk = Talk.again(last.talk);
        this.talk = talk;
        if (!last.talk.isCut) return;
        // Where nothing had become of it yet, the person has their words back.
        if (!this.isBack || talk.id) {
            this.trouble = say("{agent} was stopped as the studio closed", { agent: talk.name });
        } else {
            this.clear();
            this.wish ||= talk.wishes.at(-1) ?? "";
        }
    }

    #desk(): Desk {
        return {
            work: this.#studio.work,
            pictures: () => [...(this.talk?.pictures ?? []), ...this.picked].slice(-FEW),
            sidesOf,
            read: looks.read,
            ideas: looks.ideas,
            png: (svg) => pictureOf(new TextEncoder().encode(svg)).encode("png"),
            pixels: (svg) => pictureOf(new TextEncoder().encode(svg)).pixels(),
            asks: (question, looks) => this.#ask(question, looks),
            done: () => this.#finish(),
            say,
        };
    }

    #meet(here: readonly string[]): void {
        this.here = here;
        this.#held = this.#held.filter((name) => here.includes(name));
        // One that Glint has started says itself how it ends.
        if (this.talk && !this.talk.agent && !here.includes(this.talk.name)) this.talk.end();
    }

    /** Has an agent use a tool, and shows the person what it does. */
    async #use(tool: Tool, input: any, { agent, signal }: { agent: string; signal: AbortSignal }): Promise<Answer> {
        if (this.#held.includes(agent)) return { text: HELD };
        const { work } = this.#studio;
        const { history } = work;
        const talk = this.#talkWith(agent);
        const deed = say(deedOf(tool.name, input, sideNamed(work.isDark)));
        talk.now = deed;
        this.sight.show();
        try {
            const answer = await tool.does(input, { signal });
            // A step has a name of its own, and isn't told if nothing has come of it. A question was told as it was
            // asked.
            if (input.step === undefined ? tool.name !== ASKS : work.history.here !== history.here) {
                talk.does(input.step ?? deed);
            }
            talk.sees = answer.pictures?.[0] ?? talk.sees;
            return answer;
        } finally {
            talk.now = undefined;
            if (!talk.agent) this.#wait(talk);
            this.#keep();
            if (work.history !== history) await this.#studio.renew();
        }
    }

    /** The talk that an agent goes on with. The first call of one that the person has connected begins another. */
    #talkWith(name: string): Talk {
        clearTimeout(this.#quiet);
        const { talk } = this;
        if (talk?.isAtWork) return talk;
        if (talk?.name === name && !talk.isOver) {
            talk.begin();
            return talk;
        }
        this.clear();
        this.talk = new Talk(name, this.#studio.work.history.here);
        this.sight.tell(
            say("{agent} begins to change the look. You can watch it under “Your agent”.", { agent: name }),
        );
        return this.talk;
    }

    /** Takes it that an agent has ended, once it has done nothing for a while. Nobody says when one of those has. */
    #wait(talk: Talk): void {
        clearTimeout(this.#quiet);
        this.#quiet = setTimeout(() => {
            talk.end();
            this.sight.show();
        }, QUIET);
    }

    /** The look has its name. One that Glint has started has a word to say after that, and ends then. */
    #finish(): void {
        const { talk } = this;
        if (!talk) return;
        talk.isDone = true;
        if (talk.agent) return;
        talk.isAtWork = false;
        this.sight.tell(say("{agent} is done", { agent: talk.name }));
    }

    /** Has the chosen agent do what the person has written. It goes on while they press whatever they like. */
    async begin(): Promise<void> {
        const { work } = this.#studio;
        const { agent, picked } = this;
        if (!agent || !this.hasWish || this.talk?.isAtWork) return;
        const words = this.wish.trim() || say("Make it look like what I show you");
        await work.catchUp();
        const { theme, isDark, history } = work;
        const talk = this.talk?.agent === agent.id ? this.talk : new Talk(agent.name, history.here, agent.id);
        const wish = wishOf(words, {
            language: app.language,
            isDark,
            goesOn: talk.id !== undefined,
            hasLook: Object.keys(styleOf(theme)).length > 0,
            name: theme.name,
            before: talk.wishes,
            hasPictures: picked.length > 0,
            isLong: this.time === "all",
        });
        const asked = agents.ask(agent.id, wish, { goesOn: talk.id });
        this.clear();
        this.wish = "";
        this.#brings([]);
        this.talk = talk;
        this.release();
        talk.begin();
        talk.hears(words, picked);
        this.#keep();
        this.#asked = asked;
        void this.#follow(asked, talk, words, picked);
    }

    /** Has these pictures go with what the person writes next. */
    #brings(pictures: readonly Shown[]): void {
        this.brought = pictures;
        this.picked = pictures;
    }

    /** Hears what an agent says, until it ends. */
    async #follow(asked: Asked, talk: Talk, words: string, pictures: readonly Shown[]): Promise<void> {
        let error: unknown;
        try {
            for await (const { says } of asked) {
                if (says === undefined) continue;
                talk.says(says);
                this.sight.show();
            }
            const { id, text } = await asked;
            talk.id = id;
            talk.says(text);
        } catch (why) {
            error = why;
        }
        // Something else can be under way since the person has stopped it. As the studio closes, it is kept as it was then.
        if (this.#asked !== asked || this.talk !== talk || this.#studio.given.signal.aborted) return;
        this.#asked = undefined;
        this.release();
        talk.end();
        if (error) this.#fails(error, talk, words, pictures);
        else this.sight.tell(say("{agent} is done", { agent: talk.name }));
        this.#keep();
    }

    /** An agent has ended with this `error`, or was stopped, before it was done with what the person's `words` say. */
    #fails(error: unknown, talk: Talk, words: string, pictures: readonly Shown[]): void {
        // Where nothing has become of it, there is nothing to go on with, and the person can say it otherwise.
        if (this.isBack && !talk.id) this.clear();
        if (!this.talk || !isStop(error)) {
            this.wish ||= words;
            if (this.brought.length === 0) this.#brings(pictures);
        }
        if (isStop(error)) return this.sight.show();
        this.trouble = error instanceof Error ? error.message : String(error);
        this.sight.tell(this.trouble);
    }

    /** Has the agent at work do nothing more. What it has made stays. */
    stop(): void {
        const { talk } = this;
        if (!talk) return;
        talk.isAtWork = false;
        this.question = undefined;
        // One that the person has connected Glint can't end. That hears of it with its next call.
        this.#held = [...this.#held, talk.name];
        this.#asked?.stop();
    }

    /** Lets the one go on that was stopped. */
    release(): void {
        this.#held = this.#held.filter((name) => name !== this.talk?.name);
    }

    /** Has the person choose, and says what they did whenever they do something. */
    #ask(text: string, all: readonly Look[]): Promise<Reply> {
        const { promise, resolve } = Promise.withResolvers<Reply>();
        const seen = this.#studio.work.isDark;
        const choices = all.map(({ name, theme, isDark = seen }) => ({ theme, isDark, title: name }));
        this.question = { text, choices, words: "", answer: resolve };
        this.talk?.does(say("Asks you: {question}", { question: text }));
        this.sight.tell(say("{agent} asks you: {question}", { agent: this.talk?.name ?? "", question: text }));
        return promise;
    }

    /**
     * What the person says to the question: the look that they take, if it is one of them, and what they have written.
     */
    async answer(choice?: Choice): Promise<void> {
        const { question, talk } = this;
        if (!question || !talk) return;
        if (choice) await this.#studio.work.change(choice.title, () => choice.theme, { isDark: choice.isDark });
        const words = question.words.trim();
        this.question = undefined;
        question.answer({ look: choice?.title, words });
        const said = words || (choice ? say("I take {name}", { name: choice.title }) : say("None of these"));
        if (!talk.agent || !talk.isOver) return talk.hears(said);
        if (!choice && !words) return;
        // It has ended meanwhile, and goes on with what they say. That costs them something, and they press a button
        // for it: a tile isn't one.
        this.wish = said;
        if (!choice) await this.begin();
    }

    /** Brings back the look that there was before the agent, or from there the one that it has made. */
    async swap(): Promise<void> {
        const { work } = this.#studio;
        const { talk } = this;
        if (!talk) return;
        if (this.isBack) return work.goTo(talk.after);
        talk.after = work.history.here;
        await work.goTo(talk.before);
    }

    /** Begins with something else. The look stays as it is, and so does what the person is writing. */
    clear(): void {
        this.talk = undefined;
        this.question = undefined;
        this.trouble = undefined;
    }
}

/** The one of each studio that is open. */
const sessions = new WeakMap<Studio, Session>();

export function sessionOf(studio: Studio): Session {
    const session = sessions.get(studio) ?? new Session(studio);
    sessions.set(studio, session);
    return session;
}
