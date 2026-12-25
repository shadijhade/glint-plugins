// The tab "Save and share": the look gets a name and becomes a theme of its own, which others can have too.

import { type Content, looks, type Sign, ui } from "glint";
import { ready } from "../making/check.ts";
import { MOST_TAGS, tagsFor } from "../making/fits.ts";
import { paletteOf } from "../making/theme.ts";
import { say } from "../words.ts";
import { asText } from "./as-text.ts";
import { check, countOf, faultsOf } from "./check.ts";
import { elsewhere } from "./elsewhere.ts";
import { eyes } from "./eyes.ts";
import { placard } from "./placard.ts";
import { Said } from "./said.ts";
import type { Side, Studio } from "./studio.ts";

/** How many tags there are to press at most before the person asks for more. */
const FEW = 6;

export function finish(studio: Studio): Side {
    const { work, given } = studio;
    const said = new Said(work);
    let hasAllTags = false;

    const door = (label: string, icon: Sign, side: () => Side) =>
        ui.button(label, () => studio.over(label, side()), { icon });

    /** The look as on a poster: both of its sides when it is made for both, with a line between them to drag. */
    function cover(): Content {
        const { name, side } = said.words;
        const on = (isDark: boolean) => looks.picture(said.theme, { isDark, shows: "cover" });
        return side === "both" ? ui.compare(on(false), on(true), name) : ui.picture(on(side === "dark"), name);
    }

    function naming(): Content {
        const { words, isSaved, namesake } = said;
        const hint = !words.name.trim()
            ? say("It needs a name")
            : isSaved
              ? say("It is among your themes")
              : namesake
                ? say("It replaces your “{name}”", { name: namesake.name })
                : say("It becomes a new theme of yours");
        return [
            ui.input("", words.name, { id: say("Name"), hint, change: (name) => said.say({ name }) }),
            ui.button(isSaved ? say("Saved") : say("Save"), () => said.save(), {
                main: true,
                icon: isSaved ? "check" : "save",
                off: isSaved || !words.name.trim(),
            }),
            !isSaved && namesake && ui.button(say("Keep both"), () => said.saveBeside(), { icon: "copy-plus" }),
            ui.button(say("Think of another name"), () => said.rename(), { icon: "dices", small: true }),
        ];
    }

    /** The tags to press: those of the theme and those that go with it, and all others once the person asks for them. */
    function tagging(): Content {
        const chosen = said.words.tags;
        const { isDark, seen } = said.shown;
        const tags = tagsFor(work.theme, isDark, seen);
        const own = chosen.filter((tag) => !tags.some((one) => one.tag === tag));
        const usual = tags.filter(({ tag, fits }, at) => hasAllTags || (fits && at < FEW) || chosen.includes(tag));
        const all = [...own, ...usual.map(({ tag }) => tag)];
        return [
            ui.text(say("Tags, up to {n}", { n: MOST_TAGS })),
            all.map((tag) => {
                const isOn = chosen.includes(tag);
                const next = isOn ? chosen.filter((one) => one !== tag) : [...chosen, tag];
                const off = next.length > MOST_TAGS;
                return ui.button(say(tag), () => said.say({ tags: next }), { icon: isOn ? "check" : "plus", off });
            }),
            !hasAllTags &&
                ui.button(say("More tags"), () => void (hasAllTags = true), { icon: "ellipsis", small: true }),
        ];
    }

    /** What is wrong with the light or the dark side, if anything is. */
    function wrongIn(side: "light" | "dark"): string | undefined {
        const [own, other] = [side === "dark", side !== "dark"].map((isDark) => paletteOf(work.theme, isDark));
        if (Object.keys(own).length === 0 && Object.keys(other).length > 0) {
            return side === "dark"
                ? say("The dark has no colors of its own")
                : say("The light has no colors of its own");
        }
        if (countOf(faultsOf(work, side)) === 0) return undefined;
        return side === "dark"
            ? say("Some of it is hard to read in the dark")
            : say("Some of it is hard to read in the light");
    }

    /** Why it can be better to make it for one side only, or was: what is wrong with the other. */
    function whyOne(): string | undefined {
        const { side } = said.words;
        const [light, dark] = [side !== "light" && wrongIn("light"), side !== "dark" && wrongIn("dark")];
        return light && dark ? undefined : light || dark || undefined;
    }

    function sides(): Content {
        const { side } = said.words;
        return ui.choice(
            say("Made for"),
            side,
            [
                { value: "light", label: say("The light") },
                { value: "dark", label: say("The dark") },
                { value: "both", label: say("Both") },
            ],
            { hint: whyOne(), change: (side) => said.say({ side }) },
        );
    }

    /** Whether all of it can be read, and the way to what can't be. */
    function reading(): Content {
        const n = countOf(faultsOf(work, said.words.side));
        if (n === 0) return ui.note(say("Everything is easy to read"), "good");
        const open = () => studio.over(say("How well it reads"), check(studio, said));
        return ui.button(say("{n} things are hard to read", { n }), open, { icon: "triangle-alert" });
    }

    function sharing(): Content {
        const missing = ready(said.theme, work.sides, said.taken).filter(({ isDone }) => !isDone);
        const needed = missing.filter(({ isNeeded }) => isNeeded);
        const [lead, points] =
            needed.length > 0
                ? [say("The theme gallery takes it once it has:"), needed]
                : [say("These help others find it and like it:"), missing];
        return [
            ui.text(`### ${say("Share it")}`),
            ui.button(say("Offer it to everyone"), () => looks.share(said.theme), {
                icon: "globe",
                off: needed.length > 0,
            }),
            ui.button(say("Save its file"), () => looks.export(said.theme), { icon: "file-down" }),
            ui.button(say("Copy its text"), async () => given.copy(await looks.write(said.theme)), {
                icon: "copy",
                off: !said.words.name.trim(),
            }),
            door(say("A poster of it"), "image", () => placard(studio, said)),
            door(say("For other programs"), "app-window", () => elsewhere(studio, said)),
            points.length > 0
                ? ui.text([lead, "", ...points.map(({ label }) => `- ${say(label)}`)].join("\n"))
                : ui.text(say("It has all that others look for in a theme")),
        ];
    }

    return {
        opens: () => said.opens(),
        blocks(): Content {
            const { words, origin } = said;
            return [
                cover(),
                naming(),
                ui.input(say("Made by"), words.author, {
                    placeholder: say("Your name"),
                    hint: origin && say("It began as “{name}” by {author}", { ...origin }),
                    change: (author) => said.say({ author }),
                }),
                ui.input(say("About it"), words.about, { change: (about) => said.say({ about }) }),
                tagging(),
                sides(),
                ui.text(`### ${say("Look closer")}`),
                reading(),
                door(say("Through other eyes"), "eye", () => eyes(studio)),
                door(say("As a text"), "braces", () => asText(studio, said)),
                sharing(),
            ];
        },
    };
}
