// What a theme can say beside its colors: each key of its `style`, what can stand there, and which part of a theme it
// is in. The first of a choice is how Glint comes unless `usual` says another.

import type { Part } from "./theme.ts";

/** One thing that can be chosen. */
export interface Option {
    part: Part;
    /** What it can be, for a choice. */
    of?: readonly string[];
    /** What it is when a theme says nothing. */
    usual: string | number | boolean;
    /** Whether it is a number from 0 to 100. */
    isLevel?: boolean;
    /** Whether the light and the dark side can each have their own. */
    hasSides?: boolean;
}

const choice = (part: Part, of: string, usual = of.split(" ")[0]): Option => ({ part, of: of.split(" "), usual });
const level = (part: Part, usual: number): Option => ({ part, usual, isLevel: true });
const flag = (part: Part, usual: boolean): Option => ({ part, usual });

const CORNERS = "square slight soft round full";

export const OPTIONS: Readonly<Record<string, Option>> = {
    accentFrom: choice("colors", "own windows"),

    glowFrom: choice("background", "place accent own"),
    glowShape: choice("background", "corner lamp horizon corners whole"),
    glowStrength: level("background", 50),
    seeThrough: level("background", 50),
    pattern: {
        ...choice(
            "background",
            "none dots grid lines hatch crosses checks waves honeycomb hills stars leaves confetti own",
        ),
        hasSides: true,
    },
    patternStrength: level("background", 50),
    scene: {
        ...choice(
            "background",
            "none peaks dunes forest meadow sea reef clouds blossom city rooftops planets sunset rays shapes ribbons " +
                "circuit own",
        ),
        hasSides: true,
    },
    sceneStrength: level("background", 70),
    weather: {
        ...choice("background", "none snow rain petals leaves fireflies bubbles embers stars code"),
        hasSides: true,
    },
    weatherStrength: level("background", 50),
    film: choice("background", "none scan grain vignette"),
    mirrors: choice("background", "scenes all none"),

    corners: choice("shapes", CORNERS, "soft"),
    cornerRows: choice("shapes", CORNERS, ""),
    cornerTabs: choice("shapes", CORNERS, ""),
    cornerControls: choice("shapes", CORNERS, ""),
    cornerPanels: choice("shapes", CORNERS, ""),
    cornerSheet: choice("shapes", CORNERS, ""),
    cornerBar: choice("shapes", CORNERS, ""),
    lines: choice("shapes", "none soft clear bold", "soft"),
    depth: choice("shapes", "none soft deep hard", "soft"),
    glass: choice("shapes", "none floats panels all"),
    glassKind: choice("shapes", "clear soft thick acrylic", "soft"),
    glassTint: level("shapes", 30),
    sheet: choice("shapes", "joined card islands open"),
    motion: choice("shapes", "quick usual slow springy", "usual"),
    buttons: choice("shapes", "windows dots"),

    marks: choice("files", "fill solid outline line"),
    rows: choice("files", "plain ruled cards"),
    tiles: choice("files", "plain card polaroid shelf"),
    icons: choice("files", "glint flat line glass block pixel sketch neon"),
    tones: choice("files", "kinds pastel muted two one ink"),
    names: choice("files", "plain folders kinds"),
    strokes: choice("files", "thin regular thick sharp", "regular"),
    folderSign: choice("files", "", ""),

    head: choice("bars", "hidden small regular large huge poster", "regular"),
    headAlign: choice("bars", "start center"),
    headCase: choice("bars", "plain upper lower"),
    headWeight: choice("bars", "thin regular semibold heavy", "semibold"),
    headCover: choice("bars", "none wash block card scene"),
    headPicture: flag("bars", true),
    headChips: flag("bars", true),
    headBand: flag("bars", true),
    tabs: choice("bars", "sidebar top folder title"),
    tabMarks: choice("bars", "fill solid outline line", ""),
    sidebar: choice("bars", "start end"),
    bar: choice("bars", "top bottom", "bottom"),
    barAlign: choice("bars", "start center end", "center"),
    barWords: choice("bars", "auto icons"),
    barShape: choice("bars", "floating flat strip"),
    barFill: choice("bars", "panel ink accent"),
    barHides: choice("bars", "", ""),
    address: choice("bars", "box pill line plain"),
    density: choice("bars", "compact regular roomy", "regular"),
    emblem: choice("bars", "", ""),
};

/** The choices that chance can throw: those with a few things to choose from. */
export const CHOICES = Object.entries(OPTIONS).filter(([, option]) => (option.of?.length ?? 0) > 1);
