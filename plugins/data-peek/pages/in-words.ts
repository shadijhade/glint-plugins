// Questions in the person's own words, for which one of their agents finds the SQL.

import { type Agent, agents, type Content, ui } from "glint";
import { say } from "../words.ts";
import { shortened } from "./cells.ts";
import { ABOUT, type Desk, toolsFor } from "./tools.ts";

/** The most letters that are shown of what an agent says. */
const MOST = 3000;

/** The part of the page for them. Where there is no agent, it has nothing in it. */
export async function questionsInWords(desk: Desk) {
    // The one that was asked last comes first.
    const found = await agents.found();
    let words = "";
    /** What an agent has answered last, and with which words. */
    let asked = "";
    let said = "";
    /** The last answer, for a question that goes on from there. */
    let last: { readonly agent: string; readonly id: string } | undefined;

    async function ask({ id: agent, name }: Agent): Promise<void> {
        const wish = words;
        said = "";
        await desk.progress(say("{agent} looks at the tables", { agent: name }));
        await agents.offer({ about: ABOUT, tools: toolsFor(name, desk) });
        const { id, text } = await agents.ask(agent, wish, { goesOn: last?.agent === agent ? last.id : undefined });
        last = { agent, id };
        asked = wish;
        said = shortened(text.trim(), MOST);
    }

    return {
        /** Whether the person has written something that no agent has answered yet. */
        isNew: (): boolean => words.trim() !== "" && words !== asked,
        ask: (): Promise<void> => ask(found[0]),
        /** Takes away what was said, as the page has another answer now. */
        clear: (): void => void (said = ""),
        show: (): Content =>
            found.length > 0 && [
                ui.input(say("In your own words"), words, {
                    id: "words",
                    placeholder: say("What do you want to know?"),
                    hint: say("Your agent sees the tables and their rows, and uses your own account"),
                    change: (to) => void (words = to),
                }),
                found.map((agent, at) =>
                    ui.button(at === 0 ? say("Ask {agent}", { agent: agent.name }) : agent.name, () => ask(agent), {
                        icon: at === 0 ? "sparkles" : undefined,
                        off: words.trim() === "",
                    }),
                ),
                said && ui.text(said),
            ],
    };
}
