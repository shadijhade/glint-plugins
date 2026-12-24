// "Your agent": the person says what Glint should look like, and their own agent makes it. The window changes with each
// of its steps while they watch, and any of them can be taken back.

import { type Content, files, format, looks, ui } from "glint";
import { say } from "../words.ts";
import { connect } from "./agent/connect.ts";
import { examples } from "./agent/examples.ts";
import { type Question, sessionOf } from "./agent/session.ts";
import type { Part, Talk } from "./agent/talk.ts";
import { PICTURES } from "./of-picture.ts";
import { windows } from "./of-theme.ts";
import { steps } from "./steps.ts";
import type { Side, Studio } from "./studio.ts";

/** How much there is to see at most of what was said and done. */
const PARTS = 40;

/** Where one gets an agent. */
const AGENTS = [
    { name: "Claude Code", address: "https://code.claude.com/docs/en/quickstart" },
    { name: "Gemini CLI", address: "https://geminicli.com/docs/" },
    { name: "opencode", address: "https://opencode.ai/docs/" },
    { name: "Codex", address: "https://learn.chatgpt.com/docs/codex/cli" },
];

/** `text` in one line of Markdown, as it is, whatever signs are in it. */
const asIs = (text: string): string => text.replace(/\s+/g, " ").replace(/[!-/:-@[-`{-~]/g, "\\$&");

/** What was done, line by line, in a quieter voice than what was said. */
const quietly = (deeds: readonly string[]): Content => ui.text(deeds.map((deed) => `> ${asIs(deed)}`).join("  \n"));

/** What was said, and what was done after it. */
const partly = ({ wish, says, deeds }: Part): Content => [
    wish && ui.plain(say("“{words}”", { words: wish })),
    says && ui.text(says),
    deeds.length > 0 && quietly(deeds),
];

/** The last that was said and done. */
const latest = ({ parts }: Talk): Content => parts.slice(-1).map(partly);

/** All before that, from the newest to the oldest. */
const earlier = ({ parts }: Talk): Content => parts.slice(-PARTS, -1).toReversed().map(partly);

/** Buttons that are apart from those that come after them. */
const apart = (...buttons: Content[]): Content => ui.columns([buttons]);

export function agent(studio: Studio): Side {
    const { work, given } = studio;
    const session = sessionOf(studio);

    const field = (label: string, placeholder: string, lines: number): Content =>
        ui.input(label, session.wish, { placeholder, lines, change: (words) => void (session.wish = words) });

    async function pick(): Promise<void> {
        const item = await files.pick(say("A picture"), PICTURES);
        if (item) await session.takes([item]);
    }

    /** The pictures that go with the words, and the ways to bring one. */
    const pictures = (): Content => [
        ui.dropped(say("Show it to your agent"), (items) => session.takes(items), { types: PICTURES }),
        session.brought.length > 0 &&
            ui.tiles(session.brought, {
                id: "shown",
                size: "small",
                pick: "many",
                picked: session.picked,
                picture: ({ data }) => data,
                title: ({ name }) => name,
                change: (picked) => void (session.picked = picked),
            }),
        session.hasRoom && apart(ui.button(say("Show it a picture…"), pick, { icon: "image-plus" })),
    ];

    /** Whom the wish is for, where there are several. */
    const whom = (): Content =>
        session.found.length > 1 &&
        ui.choice(
            say("Your agent"),
            session.agent?.id,
            session.found.map(({ id, name }) => ({ value: id, label: name })),
            { change: (id) => void (session.chosen = id) },
        );

    /** How long it may be at work, and what the longer way is good for. */
    const time = (): Content => [
        ui.choice(
            say("How long may it take?"),
            session.time,
            [
                { value: "few", label: say("A few minutes") },
                { value: "all", label: say("As long as it needs") },
            ],
            { change: (time) => void (session.time = time) },
        ),
        session.time === "all" &&
            ui.text(
                say("It paints light and dark by hand. That can take half an hour, and uses more of your account."),
            ),
    ];

    function connecting(): Content {
        const label = say("Connect another agent");
        return ui.button(label, () => studio.over(label, connect(studio)), { icon: "plug" });
    }

    const connected = (): Content =>
        session.here.length > 0 &&
        ui.note(
            say("Connected: {names}. Say there what Glint should look like, and watch it here.", {
                names: format.list(session.here),
            }),
            "good",
        );

    async function lookAgain(): Promise<void> {
        await session.open();
        if (session.found.length === 0) given.notify(say("Glint finds no agent on this PC yet"));
    }

    /** There is no agent on this PC that Glint could start. */
    const alone = (): Content => [
        connected(),
        session.here.length > 0 && pictures(),
        ui.text(say("Say what Glint should look like, and your own AI agent makes it while you watch")),
        ui.text(say("For that you need an agent on this PC, and an account with its maker:")),
        apart(AGENTS.map(({ name, address }) => ui.button(name, () => given.open(address), { icon: "external-link" }))),
        ui.text(say("Glint finds Claude Code, Gemini CLI and opencode by itself. Others you connect once.")),
        apart(ui.button(say("Look again"), lookAgain, { icon: "refresh-cw" }), connecting()),
    ];

    /** What an agent gets to know. */
    function sees(): Content {
        const agent = session.agent?.name ?? "";
        const text =
            "{agent} uses your own account. It sees this look, your words and what you show it, and no other files.";
        return ui.text(say(text, { agent }));
    }

    const beginning = (): Content => [
        session.trouble && ui.note(session.trouble, "bad"),
        connected(),
        field(say("What should it look like?"), say("A place, an hour, something you love…"), 5),
        apart(examples().map(({ name, wish }) => ui.button(name, () => void (session.wish = wish)))),
        pictures(),
        whom(),
        time(),
        ui.button(say("Make it"), () => session.begin(), { main: true, icon: "sparkles", off: !session.hasWish }),
        connecting(),
        sees(),
    ];

    function choosing(question: Question): Content {
        const hasWords = question.words.trim() !== "";
        return [
            ui.text`### ${question.text}`,
            windows(work, "choices", question.choices, (choice) => session.answer(choice)),
            ui.input(say("Or say what you would rather have"), question.words, {
                change: (words) => void (question.words = words),
            }),
            ui.button(hasWords ? say("Say it") : say("None of these"), () => session.answer(), {
                icon: hasWords ? "send" : "x",
            }),
        ];
    }

    const working = (talk: Talk, question?: Question): Content => [
        question ? choosing(question) : ui.progress(talk.now ?? say("{agent} is at work", { agent: talk.name })),
        apart(ui.button(say("Stop"), () => session.stop(), { icon: "square" })),
        latest(talk),
        talk.agent &&
            talk.parts.length === 1 &&
            ui.text(say("You can look at other tabs meanwhile. It stops when you close the studio.")),
        !question && talk.sees && ui.picture(talk.sees, say("What {agent} looks at", { agent: talk.name })),
        earlier(talk),
    ];

    /** What the agent has made, beside what there was before, and where one goes from here. */
    function made(talk: Talk): Content {
        const { isBack } = session;
        if (isBack && talk.after === undefined) return null;
        const { theme, isDark } = work;
        const before = work.history.moments.find(({ id }) => id === talk.before);
        return [
            before &&
                !isBack &&
                ui.compare(
                    looks.picture(before.theme, { isDark }),
                    looks.picture(theme, { isDark }),
                    say("Before and after"),
                ),
            ui.button(say("Save…"), () => studio.go("finish"), { main: true, icon: "save" }),
            before &&
                ui.button(isBack ? say("Bring it back") : say("Take it all back"), () => session.swap(), {
                    icon: isBack ? "redo-2" : "undo-2",
                }),
            ui.button(say("All steps"), () => studio.over(say("All steps"), steps(studio)), {
                icon: "clock-arrow-left",
            }),
        ];
    }

    /** How the person has it go on. One that Glint hasn't started hears that in its own window. */
    const goingOn = (talk: Talk): Content => [
        talk.agent
            ? field(say("What should be different?"), say("A little warmer, and no rain"), 3)
            : ui.text(say("What should be different? Say it to {agent} in its own window.", { agent: talk.name })),
        pictures(),
        talk.agent && whom(),
        apart(
            talk.agent && ui.button(say("Go on"), () => session.begin(), { icon: "send", off: !session.hasWish }),
            session.isHeld &&
                ui.button(say("Let {agent} go on", { agent: talk.name }), () => session.release(), { icon: "play" }),
            ui.button(say("Something new"), () => session.clear(), { icon: "sparkles" }),
        ),
    ];

    /** What the look is called now, and its line. */
    const named = (): Content => {
        const { name, about } = work.theme;
        return [name && ui.text`### ${name}`, about && ui.plain(about)];
    };

    const ended = (talk: Talk, question?: Question): Content => [
        session.trouble && ui.note(session.trouble, "bad"),
        question && choosing(question),
        talk.isDone && !session.isBack && named(),
        latest(talk),
        made(talk),
        goingOn(talk),
        earlier(talk),
    ];

    return {
        opens: () => session.open(),
        blocks() {
            session.sight.isSeen = true;
            const { talk, question, found } = session;
            if (!talk) return found.length > 0 ? beginning() : alone();
            return talk.isAtWork ? working(talk, question) : ended(talk, question);
        },
    };
}
