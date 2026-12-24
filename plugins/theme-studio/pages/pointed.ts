// The options of a part of the window that the person has pointed at, and over them six ways to have that part.

import { looks } from "glint";
import { addressNear, titleCorner, titleNear } from "./background/near-title.ts";
import { windowNear } from "./background/near-window.ts";
import { bare } from "./background/small.ts";
import { near, small } from "./background/views.ts";
import { HEADERS, TOOLBARS } from "./bars.ts";
import { FILES } from "./files.ts";
import type { Side, Studio } from "./studio.ts";
import { type Kind, type Says, ways } from "./ways.ts";

const cover = small("cover");

/** One of Glint's own scenes, strong enough to be seen behind the files. */
const inScene = (scene: string, says: Says): Says => ({ scene, sceneStrength: 90, ...says });

const BEHINDS: Kind = {
    id: "behind-ways",
    of: [
        "scene",
        "sceneStrength",
        "pattern",
        "weather",
        "weatherStrength",
        "glowFrom",
        "glowShape",
        "glowStrength",
        "film",
    ],
    ways: {
        "Snow in the mountains": inScene("peaks", { weather: "snow", weatherStrength: 75 }),
        "Among the planets": inScene("planets", { weather: "stars", weatherStrength: 70 }),
        "Rain in the city": inScene("city", { weather: "rain", weatherStrength: 80 }),
        "Falling blossom": inScene("blossom", { weather: "petals", weatherStrength: 75 }),
        "Coral reef": inScene("reef", { weather: "bubbles", weatherStrength: 70 }),
        "Meadow at night": inScene("meadow", { weather: "fireflies", weatherStrength: 80 }),

        "Autumn in the forest": inScene("forest", { weather: "leaves", weatherStrength: 75 }),
        "Sunset on a screen": inScene("sunset", { film: "scan" }),
        "Stars over the sea": inScene("sea", { weather: "stars" }),
        "Old poster": inScene("rays", { film: "grain" }),
        "Inside a computer": inScene("circuit", { weather: "code" }),
        "Sparks over the dunes": inScene("dunes", { glowShape: "horizon", glowStrength: 80, weather: "embers" }),
    },
    picture: (look, isDark) => cover(bare(look), isDark),
};

const TITLES: Kind = {
    id: "title-ways",
    of: ["address", "buttons"],
    ways: {
        "Pill and dots": { address: "pill", buttons: "dots" },
        "Box and icons": { address: "box" },
        "Line and dots": { address: "line", buttons: "dots" },
        "Only words": { address: "plain" },
        "Box and dots": { address: "box", buttons: "dots" },
        "Pill and icons": { address: "pill" },
    },
    picture: near(titleNear, titleCorner),
};

const ADDRESSES: Kind = {
    id: "address-ways",
    of: ["address", "cornerControls"],
    ways: {
        Pill: { address: "pill" },
        "Sharp box": { address: "box", cornerControls: "square" },
        Underlined: { address: "line" },
        "Soft box": { address: "box", cornerControls: "soft" },
        "Only words": { address: "plain" },
        "Slightly soft box": { address: "box", cornerControls: "slight" },
    },
    picture: near(addressNear, titleCorner),
};

const SIDEBARS: Kind = {
    id: "sidebar-ways",
    of: ["sidebar", "tabs", "marks", "cornerRows", "density", "strokes"],
    ways: {
        "Full color": { marks: "solid", cornerRows: "round", strokes: "thick" },
        "On the other side": { sidebar: "end", marks: "line" },
        Compact: { density: "compact", cornerRows: "square", strokes: "thin" },
        "Places only": { tabs: "top", marks: "fill" },
        "Round outlines": { marks: "outline", cornerRows: "full" },
        Roomy: { density: "roomy", marks: "line", cornerRows: "square" },
    },
    picture: small("list", { head: "hidden" }),
};

const TABS: Kind = {
    id: "tab-ways",
    of: ["tabs", "cornerTabs", "tabMarks", "density"],
    ways: {
        "Over the files": { tabs: "top", cornerTabs: "soft" },
        "Paper folders": { tabs: "folder", cornerTabs: "round" },
        "Pills in color": { tabMarks: "solid", cornerTabs: "full" },
        "Outlined over the files": { tabs: "top", tabMarks: "outline", cornerTabs: "full" },
        "Sharp folders": { tabs: "folder", tabMarks: "line", cornerTabs: "square" },
        "Outlined in the sidebar": { tabMarks: "outline", cornerTabs: "square", density: "roomy" },
    },
    picture: near(windowNear, titleCorner),
};

const PREVIEWS: Kind = {
    id: "preview-ways",
    of: ["sheet", "cornerSheet", "lines", "depth"],
    ways: {
        "Round card": { sheet: "card", cornerSheet: "round", depth: "deep" },
        Islands: { sheet: "islands", cornerSheet: "round", lines: "none" },
        "Bold frame": { sheet: "card", cornerSheet: "slight", lines: "bold", depth: "hard" },
        Open: { sheet: "open", lines: "none", depth: "none" },
        "Fine lines": { sheet: "joined", cornerSheet: "square", lines: "clear", depth: "none" },
        "Square islands": { sheet: "islands", cornerSheet: "square", lines: "clear" },
    },
    picture: near(windowNear, titleCorner),
};

/** The ways for each part of the window, by an option that tells it from the parts that come after it here. */
const KINDS: readonly (readonly [option: string, kind: Kind])[] = [
    ["scene-kind", BEHINDS],
    ["window-buttons", TITLES],
    ["address", ADDRESSES],
    ["sidebar-side", SIDEBARS],
    ["corners-tabs", TABS],
    ["head-size", HEADERS],
    ["rows", FILES],
    ["bar-shape", TOOLBARS],
    ["depth", PREVIEWS],
];

/** The page of a part with these `options`. */
export function pointed(studio: Studio, options: readonly string[]): Side {
    const [, kind] = KINDS.find(([option]) => options.includes(option)) ?? [];
    if (!kind) return { blocks: () => looks.rows(options) };
    const six = ways(studio, kind);
    return { opens: six.opens, blocks: () => [six.blocks(), looks.rows(options)] };
}
