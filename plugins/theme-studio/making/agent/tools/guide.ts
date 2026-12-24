// The tool with which an agent reads how a theme is made that people love.

import type { Bench } from "../bench.ts";
import type { Tool } from "../desk.ts";
import { GUIDE } from "../guide.ts";
import { oneOf, takes } from "./schema.ts";

export const guiding = (_: Bench): Tool => ({
    name: "read_guide",
    reads: true,
    about:
        "Read this before you do anything else: how Glint's window is made, and how one makes a theme for it that " +
        'people love. You can\'t know this from elsewhere. Begin with the topic "start", and read each of the ' +
        "others before you do what it is about. A topic takes a minute and saves you many poor tries.",
    takes: takes(
        {
            topic: oneOf(
                Object.entries(GUIDE)
                    .map(([name, { when }]) => `"${name}": ${when}`)
                    .join(". ") + ".",
                Object.keys(GUIDE),
            ),
        },
        "topic",
    ),
    does: ({ topic }: { topic: string }) => Promise.resolve({ text: GUIDE[topic].text() }),
});
