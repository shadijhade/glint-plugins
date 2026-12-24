// The tab "Header and bars": the head over the files, the toolbar, and where the parts of the window are.

import { say } from "../words.ts";
import { toolbarCorner, toolbarNear } from "./background/near-toolbar.ts";
import { titleCorner } from "./background/near-title.ts";
import { windowNear } from "./background/near-window.ts";
import { near, small } from "./background/views.ts";
import type { Side, Studio } from "./studio.ts";
import { type Kind, shelved } from "./ways.ts";

/** Nothing in the head but the folder and its name. */
const BARE = { headChips: false, headBand: false };

export const HEADERS: Kind = {
    id: "header-ways",
    of: ["head", "headAlign", "headCase", "headWeight", "headCover", "headPicture", "headChips", "headBand"],
    ways: {
        Poster: { head: "poster", headWeight: "heavy", headCase: "upper", ...BARE },
        "Color block": { head: "large", headCover: "block", headWeight: "heavy" },
        "One line": { head: "small", ...BARE },
        "Thin capitals": {
            head: "huge",
            headAlign: "center",
            headWeight: "thin",
            headCase: "upper",
            ...BARE,
            headPicture: false,
        },
        Card: { head: "large", headCover: "card", headAlign: ["start", "center"] },
        "Fading color": { head: "large", headCover: "wash" },

        "Title page": { head: "huge", headAlign: "center", headWeight: "regular", ...BARE },
        "Name on a block": { head: "huge", headCover: "block", headCase: "upper", headPicture: false, ...BARE },
        "No header": { head: "hidden" },
        "Small letters": { head: "huge", headWeight: "heavy", headCase: "lower", headPicture: false },
        "In the middle": { headAlign: "center", headCover: "wash", headChips: false },
        "Quiet poster": { head: "poster", headWeight: "thin", headCase: "lower", ...BARE },
    },
    // With the toolbar over it there is little room for what it is about.
    picture: small("list", { bar: "bottom" }),
};

export const TOOLBARS: Kind = {
    id: "toolbar-ways",
    of: ["bar", "barAlign", "barShape", "barFill", "barWords"],
    ways: {
        "Strip at the top": { bar: "top", barShape: "strip", barAlign: "start" },
        "Reversed island": { barFill: "ink", barWords: "icons" },
        "Colored strip": { barShape: "strip", barFill: "accent" },
        "Part of the window": { bar: "top", barShape: "flat", barAlign: "start" },
        "Colored island": { barFill: "accent", barWords: "icons", barAlign: ["start", "end"] },
        "Island at the top": { bar: "top", barWords: ["auto", "icons"] },

        "Reversed strip": { barShape: "strip", barFill: "ink", barAlign: "start" },
        "Icons at the end": { bar: "top", barShape: "flat", barAlign: "end", barWords: "icons" },
        "Island in the corner": { barAlign: "end", barWords: "icons" },
        "Colored strip at the top": { bar: "top", barShape: "strip", barFill: "accent", barWords: "icons" },
        "Strip at the bottom": { barShape: "strip", barWords: "icons" },
        "Reversed at the top": { bar: "top", barFill: "ink", barWords: "icons", barAlign: ["center", "end"] },
    },
    picture: near(toolbarNear, toolbarCorner),
};

const LAYOUTS: Kind = {
    id: "layout-ways",
    of: ["tabs", "sidebar", "address", "density"],
    ways: {
        "Tabs over the files": { tabs: "top" },
        "Paper folders": { tabs: "folder" },
        "Sidebar on the other side": { sidebar: "end" },
        Compact: { density: "compact", address: "line" },
        Roomy: { density: "roomy", address: "pill" },
        Bare: { tabs: "top", address: "plain", density: "roomy" },

        "Folders and the other side": { tabs: "folder", sidebar: "end", address: "pill" },
        "Compact and mirrored": { sidebar: "end", density: "compact", address: "plain" },
        "Many files": { tabs: "top", density: "compact", address: "box" },
        Desk: { tabs: "folder", density: "roomy", address: "line" },
        "Tabs and the other side": { tabs: "top", sidebar: "end", address: "line" },
        "Compact folders": { tabs: "folder", density: "compact", address: "plain" },
    },
    picture: near(windowNear, titleCorner),
};

export const bars = (studio: Studio): Side =>
    shelved(studio, [
        { kind: HEADERS, label: () => say("Header"), sections: ["folder-header"] },
        { kind: TOOLBARS, label: () => say("Toolbar"), sections: ["toolbar"] },
        { kind: LAYOUTS, label: () => say("Layout"), sections: ["layout"] },
    ]);
