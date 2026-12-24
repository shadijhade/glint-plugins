// The theme as a poster, wide or tall: a picture to show around, seen here before it is saved.

import { pictureOf, ui } from "glint";
import { poster, type Shape } from "../making/poster.ts";
import { say } from "../words.ts";
import { put } from "./put.ts";
import type { Said } from "./said.ts";
import type { Side, Studio } from "./studio.ts";

export function placard({ work, given }: Studio, said: Said): Side {
    let shape: Shape = "wide";

    function drawn(): string {
        const { author } = said.words;
        const by = author.trim() && say("by {name}", { name: author.trim() });
        return poster(said.theme, work.seen, shape, { by, made: say("Made in Glint") });
    }

    return {
        blocks() {
            const { name } = said.words;
            const svg = drawn();
            const bytes = new TextEncoder().encode(svg);
            return [
                ui.picture(bytes, name),
                ui.choice(
                    say("Shape"),
                    shape,
                    [
                        { value: "wide", label: say("Wide") },
                        { value: "tall", label: say("Tall") },
                    ],
                    { change: (value) => void (shape = value) },
                ),
                ui.button(
                    say("Save the picture"),
                    () => put(given, name, ".png", () => pictureOf(bytes).encode("png")),
                    {
                        main: true,
                        icon: "image-down",
                    },
                ),
                ui.button(say("Save it as a drawing"), () => put(given, name, ".svg", () => svg), { icon: "pen-tool" }),
                ui.text(say("A drawing stays sharp at any size, but fewer programs can show it")),
            ];
        },
    };
}
