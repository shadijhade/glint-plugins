// The look as the text of its file. What is typed there is worn as soon as it can be read.

import { isForPerson, looks, ui } from "glint";
import { isSame } from "../making/theme.ts";
import { say } from "../words.ts";
import type { Said } from "./said.ts";
import type { Side, Studio } from "./studio.ts";

export function asText({ work }: Studio, said: Said): Side {
    let text = "";
    let wrong: string | undefined;

    async function typed(now: string): Promise<void> {
        text = now;
        try {
            const theme = await looks.read(now);
            wrong = undefined;
            if (!isSame({ ...theme, mode: undefined }, work.theme)) {
                await work.change(say("Its text"), () => theme, { joins: "text" });
            }
            const { name, author = "", about = "", tags = [], mode } = theme;
            await said.opens();
            await said.say({ name, author, about, tags, side: mode === "light" || mode === "dark" ? mode : "both" });
        } catch (error) {
            if (!isForPerson(error)) throw error;
            wrong = error.message;
        }
    }

    return {
        async opens() {
            await said.opens();
            text = await looks.write(said.theme);
            wrong = undefined;
        },
        blocks: () => [
            ui.input("", text, { id: say("The text of the theme"), lines: 28, code: true, wrong, change: typed }),
        ],
    };
}
