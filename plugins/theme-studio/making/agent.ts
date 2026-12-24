// What the person's own agent gets from the Studio: what it is told, and the tools with which it makes a theme.

import { Bench } from "./agent/bench.ts";
import type { Answer, Desk, Tool } from "./agent/desk.ts";
import { together } from "./agent/said.ts";
import { changing, undoing } from "./agent/tools/changing.ts";
import { drawing } from "./agent/tools/drawing.ts";
import { guiding } from "./agent/tools/guide.ts";
import { drawingOf, picturing, reading, seeing } from "./agent/tools/looking.ts";
import { judging } from "./agent/tools/judging.ts";
import { asking, finishing } from "./agent/tools/person.ts";
import { adding, beginning, making, mirroring } from "./agent/tools/studio.ts";

export { ABOUT, wishOf } from "./agent/about.ts";
export type { Answer, Desk, Look, Reply, Shown, Tool } from "./agent/desk.ts";

/** The tools in the order in which they are mostly needed. */
const TOOLS = [
    guiding,
    picturing,
    seeing,
    reading,
    drawingOf,
    changing,
    drawing,
    beginning,
    making,
    adding,
    mirroring,
    judging,
    asking,
    undoing,
    finishing,
];

/** All tools for one look. Each says first what has happened since the agent's last call. */
export function toolsFor(desk: Desk): readonly Tool[] {
    const bench = new Bench(desk);
    const told = (tool: Tool): Tool => ({
        ...tool,
        async does(input, call): Promise<Answer> {
            const news = await bench.news();
            try {
                const { text, pictures } = await tool.does(input, call);
                return { text: together(news, text), pictures };
            } finally {
                bench.leaves();
            }
        },
    });
    return TOOLS.map((tool) => told(tool(bench)));
}
