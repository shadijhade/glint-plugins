// All that the studio has, to be found by a word: the options of the look, effects, what it draws, and its pages.

import { type Content, type Drawn, type LookOption, looks, type Sign, ui } from "glint";
import { dressed, MAKERS, usual } from "../making/drawn/index.ts";
import { EFFECTS } from "../making/effects.ts";
import { say } from "../words.ts";
import { bare } from "./background/small.ts";
import { BEGINNINGS } from "./beginnings.ts";
import { OWN_ICONS } from "./own-icons.ts";
import type { Side, Studio, Tab } from "./studio.ts";

/** How many options are shown at once, and how many small windows. */
const [OPTIONS, WINDOWS] = [12, 6];

/** What the name of something is, and what else there is to say of it. */
interface Words {
    readonly label: string;
    readonly more?: string;
}

/** Something that the look can have with one press, as it is seen in a small window. */
interface Thing extends Words {
    readonly tab: Tab;
    readonly id: string;
    picture(): Drawn;
}

/** A page of the studio. */
interface Place extends Words {
    readonly icon: Sign;
    opens(): Promise<void>;
}

/** `text` as it is compared: without capitals, and without marks on its letters. */
const folded = (text: string): string => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Those in which each word of `text` is found. The ones that are called so come first. */
export function found<Of>(all: readonly Of[], text: string, wordsOf: (one: Of) => Words): Of[] {
    const words = folded(text).split(/\s+/).filter(Boolean);
    if (words.length === 0) return [];
    const has = (said: string) => words.every((word) => folded(said).includes(word));
    const isNamed = (one: Of) => has(wordsOf(one).label);
    const those = all.filter((one) => has(`${wordsOf(one).label} ${wordsOf(one).more ?? ""}`));
    return those.sort((one, other) => Number(isNamed(other)) - Number(isNamed(one)));
}

const wordsOfOption = ({ label, hint, sectionLabel, of }: LookOption): Words => ({
    label,
    more: [hint, sectionLabel, ...(of ?? [])].join(" "),
});

export function find(studio: Studio): Side {
    const { work } = studio;
    let options: readonly LookOption[] = [];
    let text = "";

    const places: readonly Place[] = [
        ...studio.tabs.map(({ value, label, icon }) => ({ label, icon, opens: () => studio.go(value) })),
        ...BEGINNINGS.map(({ label, icon, more, opens }) => ({
            label: label(),
            icon,
            more,
            opens: () => opens(studio),
        })),
        {
            label: say("Your own icons"),
            icon: "image-up",
            more: `${say("Folders")} ${say("Files")} SVG`,
            opens: () => studio.go("files", OWN_ICONS),
        },
    ];

    const effects = EFFECTS.map(({ id, label, detail, make }): Thing => ({
        tab: "effects",
        id,
        label: say(label),
        more: say(detail),
        picture: () => looks.picture(make(work.theme, 100, work.sides), { isDark: work.isDark }),
    }));

    const drawings = MAKERS.map((maker): Thing => {
        const { id, label, detail, uses } = maker;
        const [use] = uses;
        const drawing = () => maker.draw({ use, seed: 1, values: usual(maker) });
        return {
            tab: "background",
            id,
            label: say(label),
            more: say(detail),
            picture: () =>
                looks.picture(bare(dressed(work.theme, use, drawing()), use), { isDark: work.isDark, shows: "cover" }),
        };
    });

    const windows = (title: string, id: string, things: readonly Thing[]): Content =>
        things.length > 0 && [
            ui.text(`### ${title}`),
            ui.tiles(things.slice(0, WINDOWS), {
                id,
                size: "medium",
                picture: (thing) => thing.picture(),
                title: ({ label }) => label,
                open: ({ tab, id }) => studio.go(tab, id),
            }),
        ];

    function results(): Content {
        const all = found(options, text, wordsOfOption);
        const [opens, shines, draws] = [places, effects, drawings].map((all) =>
            found<Words>(all, text, (one) => one),
        ) as [Place[], Thing[], Thing[]];
        if (opens.length + shines.length + draws.length + all.length === 0) {
            return ui.text(say("Nothing matches that"));
        }
        return [
            // In a column they stay where they are, also while nothing comes after them.
            opens.length > 0 && ui.columns([opens.map(({ label, icon, opens }) => ui.button(label, opens, { icon }))]),
            windows(say("Effects"), "effects", shines),
            windows(say("Drawings"), "drawings", draws),
            all.length > 0 && [
                ui.text(`### ${say("Options")}`),
                looks.rows(all.slice(0, OPTIONS).map(({ id }) => id)),
                all.length > OPTIONS && ui.text(say("{n} more", { n: all.length - OPTIONS })),
            ],
        ];
    }

    return {
        async opens() {
            options = await looks.options();
        },
        blocks: () => [
            ui.input(say("What it is about"), text, {
                placeholder: say("Corners, neon, a forest…"),
                change: (typed) => void (text = typed),
            }),
            text.trim() ? results() : ui.text(say("Options, effects, drawings and pages: all that the studio has")),
        ],
    };
}
