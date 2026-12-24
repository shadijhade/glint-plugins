// The tools for what is between the agent and the person: looks to choose from, and the end, with a name for the theme.

import { MOST_TAGS, TAGS } from "../../fits.ts";
import type { Bench } from "../bench.ts";
import type { Answer, Look, Reply, Tool } from "../desk.ts";
import { lost } from "../reading.ts";
import { hard, listed, quotedAll, SIDES, type SideName, together } from "../said.ts";
import { ANEW, CHANGES, tooMany } from "./changing.ts";
import { list, oneOf, takes, text } from "./schema.ts";

/** How long an agent waits for what the person says: most of them give up after ten minutes. */
const PATIENCE = 9.5 * 60_000;

/** How long the words of a theme can be, as Glint and its gallery have it. */
const [NAME, ABOUT, TAG] = [40, 160, 16];

interface Question {
    readonly question: string;
    readonly looks: readonly {
        readonly name: string;
        readonly changes: Record<string, unknown>;
        readonly anew?: boolean;
        readonly show?: SideName;
    }[];
}

/** What the person said, for the agent. */
function heard({ look, words }: Reply): string {
    const wrote = words?.trim() && `They wrote: “${words.trim()}”.`;
    if (look !== undefined) return `They took ${quotedAll([look])}, and it is on now. ${wrote || "Go on from there."}`;
    if (wrote) return `They took none of them, and nothing is changed. ${wrote}`;
    return "They took none of them, and nothing is changed. Think of something that is quite otherwise, or ask them.";
}

export const asking = (bench: Bench): Tool => ({
    name: "let_them_choose",
    about:
        "Shows the person two to six looks side by side, each as a small window, with a question, and waits until " +
        "they press one, press “None of these” or write a few words. The one that they take is put on for you. Use " +
        "it once or twice, early, when there are really different ways to go: the direction of the colors, three " +
        "ideas for the same wish. Make the looks clearly different, and don't ask about details that you can decide.",
    takes: takes(
        {
            question: text("One short question in the person's language.", { minLength: 1, maxLength: 120 }),
            looks: list(
                "The looks, each as the theme is now with some changes.",
                takes(
                    {
                        name: text("What it is called: two or three words in the person's language.", {
                            maxLength: 40,
                        }),
                        changes: { ...CHANGES, description: "What is other than now, as in `change_theme`." },
                        anew: ANEW,
                        show: oneOf(
                            "The side that it is seen on, now and once they take it. Without it, the one they see.",
                            SIDES,
                        ),
                    },
                    "name",
                    "changes",
                ),
                2,
                6,
            ),
        },
        "question",
        "looks",
    ),
    async does({ question, looks }: Question, { signal }): Promise<Answer> {
        const { desk } = bench;
        const { theme } = desk.work;
        const wrong: string[] = [];
        const all: Look[] = [];
        for (const { name, changes, anew, show } of looks) {
            const wanted = await bench.takes(changes, anew);
            const made = wanted.into(theme);
            const why = [...wanted.refused, tooMany(made)].filter(Boolean);
            wrong.push(...why.map((why) => `“${name}”: ${why}`));
            all.push({ name, theme: made, isDark: show && show === "dark" });
        }
        if (wrong.length > 0)
            return { text: listed("The person hasn't seen them yet. Mend this, and ask again:", wrong) };
        const answer = desk.asks(question, all);
        const reply = await inTime(answer, signal);
        if (reply) return { text: heard(reply) };
        // They can still take one. Then the agent hears of it with what it does next.
        answer.then((reply) => bench.tell(`The person has answered “${question}”. ${heard(reply)}`)).catch(() => {});
        return {
            text:
                "The person hasn't answered yet. The looks stay on their page, and you hear of it when they take " +
                "one. Decide yourself now, or end with a sentence that asks them to choose.",
        };
    },
});

/** What the person says, or nothing when the agent has waited long enough or has given up. */
async function inTime(answer: Promise<Reply>, signal: AbortSignal): Promise<Reply | undefined> {
    const { promise, resolve } = Promise.withResolvers<undefined>();
    const timer = setTimeout(() => resolve(undefined), PATIENCE);
    signal.addEventListener("abort", () => resolve(undefined), { once: true });
    try {
        return await Promise.race([answer, promise]);
    } finally {
        clearTimeout(timer);
    }
}

interface End {
    readonly name: string;
    readonly about: string;
    readonly tags?: readonly string[];
}

/** What is wrong with the words of a theme. */
function wrongIn({ name, about, tags = [] }: End): string[] {
    const isLong = (text: string, most: number) => [...text].length > most;
    return [
        !name.trim() && "it needs a name",
        isLong(name, NAME) && `the name has more than ${NAME} letters`,
        isLong(about, ABOUT) && `the line about it has more than ${ABOUT} letters`,
        /https?:|www\.|@/i.test(name + about) && "there can be no address in it",
        tags.length > MOST_TAGS && `there can be ${MOST_TAGS} tags`,
        tags.some((tag) => isLong(tag, TAG)) && `a tag can have ${TAG} letters`,
    ].filter((one) => typeof one === "string");
}

export const finishing = (bench: Bench): Tool => ({
    name: "finish",
    about:
        "Gives the theme its name and a line about it, and tells the person that it is done. Call it last, when you " +
        "have looked at both sides and everything can be read. It doesn't save or share anything: the person does " +
        "that themselves, with a button beside your last words. After it, say goodbye in one or two sentences, and " +
        "what they could ask for next. When they ask for something else later, change it and finish again.",
    takes: takes(
        {
            name: text(
                "The theme's name, up to 40 letters: short and evocative, in the person's language, such as “Harbor " +
                    "Lights”. No brands, no known characters.",
                { maxLength: 80 },
            ),
            about: text("One line about it, up to 160 letters, in the same language: what one sees.", {
                maxLength: 400,
            }),
            tags: list(
                `Up to ${MOST_TAGS} words by which others would find it, in English and in small letters. The usual ` +
                    `ones are ${TAGS.join(", ")}.`,
                { type: "string" },
                0,
                10,
            ),
        },
        "name",
        "about",
    ),
    async does({ name, about, tags = [] }: End): Promise<Answer> {
        const wrong = wrongIn({ name, about, tags });
        if (wrong.length > 0) return { text: listed("It isn't finished. Mend this:", wrong) };
        const { work, done } = bench.desk;
        const { name: before, author } = work.theme;
        const words = { name: name.trim(), about: about.trim(), tags: tags.map((tag) => tag.trim().toLowerCase()) };
        // Who made what it began as isn't who made this.
        work.call({ ...words, author: undefined });
        done();
        const from =
            before && author
                ? `It began as “${before}” by ${author}. If much of that is still in it, call this again with a line ` +
                  "that says so."
                : "";
        const weak = [...hard(work.theme, work.sides), ...(await lost(bench.desk))];
        return {
            text: together(
                `The theme is called ${quotedAll([words.name])} now, and the person can save it with one press. ` +
                    "Nothing is saved by you.",
                from,
                listed("Something is still hard to read, so mend it and finish again:", weak),
            ),
        };
    },
});
