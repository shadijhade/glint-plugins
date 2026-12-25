// The ways to begin with something of one's own, each on a page that takes the place of the tab.

import { files, type Sign } from "glint";
import { FAMOUS } from "../making/famous.ts";
import { say } from "../words.ts";
import { agent } from "./agent.ts";
import { arms } from "./arms.ts";
import { ofFamous } from "./famous.ts";
import { hour } from "./hour.ts";
import { ofPaste } from "./of-paste.ts";
import { ofColor, ofWallpaper, openPicture, PICTURES } from "./of-picture.ts";
import { ofTheme } from "./of-theme.ts";
import type { Side, Studio } from "./studio.ts";
import { taste } from "./taste.ts";

/** One of them. */
interface Beginning {
    readonly icon: Sign;
    label(): string;
    /** What else it is found by. */
    readonly more?: string;
    opens(studio: Studio): Promise<void>;
}

/** One whose page is called as it is. */
const page = (icon: Sign, label: () => string, side: (studio: Studio) => Side | Promise<Side>): Beginning => ({
    icon,
    label,
    opens: async (studio) => studio.over(label(), await side(studio)),
});

export const BEGINNINGS: readonly Beginning[] = [
    page("bot", () => say("Your agent"), agent),
    {
        icon: "image",
        label: () => say("A picture…"),
        async opens(studio) {
            const item = await files.pick(say("A picture"), PICTURES);
            if (item) await openPicture(studio, item);
        },
    },
    page("wallpaper", () => say("The wallpaper"), ofWallpaper),
    page("pipette", () => say("One color"), ofColor),
    {
        ...page("swatch-book", () => say("Known colors"), ofFamous),
        more: FAMOUS.map(({ name }) => name).join(" "),
    },
    page("sunset", () => say("An hour of the day"), hour),
    page("scale", () => say("This or that?"), taste),
    page("shield", () => say("A coat of arms"), arms),
    page("library", () => say("A theme"), ofTheme),
    page("clipboard-paste", () => say("Something copied"), ofPaste),
];
