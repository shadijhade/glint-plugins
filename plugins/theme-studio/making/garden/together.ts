// What goes together in a look: what can be behind a window, the icons, letters and shapes that make one character, and
// where the parts of a window are.
//
// Options that belong to each other are written as one text: "icons:flat|line" is one of the two, "glowStrength:40-70"
// is a number between these, and a font has "_" for each space.

import type { Dice } from "../chance.ts";
import type { Shift } from "./bud.ts";

/** What can be behind a window, with the light, the weather by day and night, the hues and the guests that fit it. */
export const SCENERIES: Readonly<Record<string, string>> = {
    peaks: "scene:peaks glowShape:horizon|corner day:none|snow night:snow|stars hue:225|250|285|190",
    dunes: "scene:dunes glowShape:horizon|lamp film:none|grain night:none|stars hue:45|60|30 guest:cactus",
    forest:
        "scene:forest glowShape:corner|lamp day:none|leaves|rain night:fireflies|rain hue:155|170|135 " +
        "guest:fox|owl",
    meadow: "scene:meadow glowShape:horizon|corner day:petals|none night:fireflies hue:135|150|100 guest:poppies|snail",
    sea: "scene:sea glowShape:horizon night:none|stars hue:225|200|245 guest:sailboat|lighthouse|whale",
    reef: "scene:reef glowShape:lamp|corner day:bubbles night:bubbles hue:195|215|20 guest:octopus|turtle|koi",
    clouds: "scene:clouds glowShape:corner|horizon night:none|stars hue:235|255|350 guest:hot-air-balloon|paper-plane",
    blossom: "scene:blossom glowShape:corner|lamp day:petals night:petals hue:355|10|340 guest:crane-origami|lantern",
    city: "scene:city glowShape:horizon night:rain|stars|none hue:285|255|320|60 guest:cat-sitting",
    rooftops: "scene:rooftops glowShape:horizon|corner night:stars|snow hue:270|40|250 guest:cat-sitting|owl",
    planets: "scene:planets glowShape:corners|corner night:stars hue:295|270|45 guest:astronaut|rocket|ringed-planet",
    sunset: "scene:sunset glowShape:horizon film:none|scan night:none|stars hue:350|320|30 guest:cassette",
    rays: "scene:rays glowShape:corner|lamp film:none|grain hue:40|25|80",
    shapes: "scene:shapes sceneStrength:50-70 glowShape:corner|corners",
    ribbons: "scene:ribbons sceneStrength:50-70 glowShape:whole|corners",
    circuit:
        "scene:circuit sceneStrength:45-65 glowShape:corner|corners night:none|code weatherStrength:8-14 " +
        "hue:160|190|135 guest:robot",
    dots: "pattern:dots patternStrength:35-60",
    grid: "pattern:grid patternStrength:30-50",
    lines: "pattern:lines patternStrength:30-50",
    hatch: "pattern:hatch patternStrength:30-50",
    crosses: "pattern:crosses patternStrength:40-65",
    checks: "pattern:checks patternStrength:25-50",
    waves: "pattern:waves patternStrength:35-60 hue:225|200|250",
    honeycomb: "pattern:honeycomb patternStrength:30-55 hue:80|60",
    hills: "pattern:hills patternStrength:40-65 hue:140|60",
    stars: "pattern:stars patternStrength:50-75 night:none|stars hue:275|250",
    leaves: "pattern:leaves patternStrength:35-60 hue:145|160 guest:monstera|fern",
    confetti: "pattern:confetti patternStrength:25-40 seeThrough:10-30",
    plain: "glowShape:corner|lamp|corners|whole film:none|grain",
};

/** Icons, letters and shapes that make one look together, with the colors that suit them. */
export interface Character {
    options: string;
    colors?: Partial<Shift>;
    /** What can be behind it. */
    behind: string;
    /** Whether it needs the dark. */
    isOfNight?: boolean;
}

export const CHARACTERS: readonly Character[] = [
    {
        options:
            "icons:pixel tones:kinds|two strokes:sharp marks:solid corners:square lines:clear|bold depth:hard " +
            "rows:plain motion:quick|springy font:Cascadia_Mono|Consolas headFont: headCase:upper|plain " +
            "headWeight:heavy headAlign:start",
        colors: { strength: 0.3 },
        behind: "planets|sunset|city|checks|grid|stars|clouds",
    },
    {
        options:
            "icons:line tones:one|ink strokes:sharp marks:solid|outline corners:square lines:clear depth:none " +
            "rows:plain motion:quick font:Cascadia_Mono|Lucida_Console|Consolas headFont: headCase:lower|upper " +
            "headWeight:regular|heavy film:scan",
        colors: { light: -0.6, strength: 0.3 },
        behind: "circuit|lines|plain|grid",
    },
    {
        options:
            "icons:flat tones:muted|ink strokes:thin marks:line|outline corners:square|slight lines:clear depth:none " +
            "rows:ruled font:Georgia|Cambria|Constantia headFont:Georgia|Times_New_Roman headCase:plain " +
            "headWeight:regular|heavy head:large|huge headAlign:start|center headChips:false headBand:false " +
            "film:grain|none",
        colors: { warmth: 0.6, strength: -0.3 },
        behind: "plain|hatch|lines|dunes|peaks|hills",
    },
    {
        options:
            "icons:sketch tones:pastel|muted|kinds strokes:regular marks:line|fill corners:slight|soft " +
            "lines:clear|soft depth:soft rows:ruled|plain tiles:polaroid|plain font:Candara|Corbel| " +
            "headFont:Segoe_Print|Ink_Free|Segoe_Script headCase:plain headWeight:semibold film:grain|none",
        colors: { warmth: 0.4, strength: -0.1 },
        behind: "blossom|meadow|rooftops|grid|dots|clouds|leaves",
    },
    {
        options:
            "icons:neon tones:kinds|two strokes:thin marks:outline|line corners:round lines:soft depth:deep " +
            "font:Bahnschrift headFont: headCase:upper headWeight:thin film:none|scan|grain glowStrength:55-80",
        colors: { light: -0.8, strength: 0.5 },
        behind: "sunset|city|planets|circuit|rays|ribbons",
        isOfNight: true,
    },
    {
        options:
            "icons:glass tones:pastel|kinds strokes:thin marks:fill corners:round|full lines:none|soft depth:deep " +
            "motion:slow|usual sheet:islands|card font: headFont: headCase:plain headWeight:semibold|thin " +
            "seeThrough:65-85",
        behind: "ribbons|clouds|reef|peaks|sea|plain|planets",
    },
    {
        options:
            "icons:block tones:kinds|two strokes:thick marks:solid corners:square lines:bold depth:hard " +
            "motion:springy|quick font:Bahnschrift|Trebuchet_MS headFont:Impact|Bahnschrift " +
            "headCase:upper headWeight:thin head:poster|huge headAlign:start headPicture:false headChips:false " +
            "headBand:false",
        colors: { tint: 0.5, strength: 0.5, contrast: 0.5 },
        behind: "rays|shapes|dots|confetti|hatch|checks",
    },
    {
        options:
            "icons:flat|glint tones:pastel strokes:thick marks:fill corners:full lines:none|soft depth:soft " +
            "motion:springy buttons:dots|windows font:Candara|Trebuchet_MS headFont: headCase:plain " +
            "headWeight:heavy|semibold",
        colors: { light: 0.5, tint: 0.6 },
        behind: "clouds|confetti|dots|blossom|shapes|reef",
    },
    {
        options:
            "icons:line tones:muted|one strokes:thin marks:fill|line corners:soft|round lines:none depth:soft " +
            "motion:slow rows:plain font:Corbel|Candara| headFont: headCase:plain|lower headWeight:thin " +
            "head:large|huge headPicture:false headChips:false headBand:false",
        colors: { strength: -0.4, tint: -0.3 },
        behind: "peaks|sea|ribbons|hills|waves|plain|forest",
    },
    {
        options:
            "icons:line tones:one|two strokes:thin marks:outline corners:square lines:clear depth:none " +
            "rows:ruled|plain font:Bahnschrift headFont: headCase:upper headWeight:thin|regular headBand:false " +
            "headChips:false",
        colors: { strength: 0.2 },
        behind: "circuit|grid|crosses|hills",
    },
    {
        options:
            "icons:glint|flat tones:muted|kinds strokes:regular|windows marks:line corners:slight lines:soft|clear " +
            "depth:soft|deep rows:ruled tiles:shelf|card font: headFont:Palatino_Linotype|Constantia|Cambria " +
            "headCase:plain headWeight:regular head:large|regular headBand:false film:none|grain|vignette",
        colors: { warmth: 0.5 },
        behind: "rooftops|forest|leaves|waves|dunes|plain",
    },
    {
        options:
            "icons:flat tones:kinds|two strokes:regular|windows marks:line|fill corners:slight|soft lines:soft " +
            "depth:none " +
            "font: headFont:Bahnschrift| headCase:plain headWeight:heavy headBand:false",
        colors: { contrast: 0.4 },
        behind: "shapes|ribbons|plain|dots|clouds",
    },
];

/** What a character still is where the rest of a look stays. */
export const CORE = "icons tones strokes marks corners lines depth font headFont headCase headWeight".split(" ");

/** The shapes of a window, from the hardest to the softest. */
export const SHAPES: readonly string[] = [
    "corners:square lines:bold depth:hard marks:solid strokes:thick|sharp motion:quick|springy",
    "corners:square lines:clear depth:none marks:outline|line strokes:sharp|thin motion:quick",
    "corners:slight lines:clear|soft depth:soft marks:line|fill strokes:thin|regular motion:usual",
    "corners:soft lines:soft depth:soft marks:fill strokes:regular motion:usual",
    "corners:round lines:soft depth:soft|deep marks:fill strokes:regular motion:usual|slow",
    "corners:full lines:none|soft depth:deep|soft marks:fill strokes:thick|regular motion:springy|slow",
];

/** Where the parts of a window are. */
export const LAYOUTS: readonly string[] = [
    "tabs:top bar:top barShape:strip barAlign:start address:box head:regular sidebar:start",
    "tabs:top bar:bottom barShape:floating address:pill buttons:dots head:large headAlign:center",
    "tabs:folder bar:bottom barShape:strip address:box sheet:joined|card",
    "tabs:sidebar bar:top barShape:flat barWords:icons barAlign:end address:line|plain head:huge density:roomy",
    "tabs:top sidebar:end bar:bottom barShape:floating address:pill",
    "tabs:top bar:top barShape:strip barWords:icons density:compact head:small address:box|line",
    "tabs:folder|top bar:bottom barShape:strip head:poster headPicture:false headChips:false headBand:false",
    "tabs:sidebar bar:bottom barShape:floating address:pill density:roomy sheet:islands",
    "tabs:title bar:top barShape:strip|flat barAlign:start address:box|pill head:small|regular sidebar:start",
];

/** One of all that `options` can be. */
export function thrown(options: string, throws: Dice): Record<string, any> {
    const all = options.split(" ").map((option) => {
        const [key, values] = option.split(":");
        const value = throws.one(values.split("|")).replaceAll("_", " ");
        const [least, most = least] = value.split("-").map(Number);
        if (value && !Number.isNaN(least + most)) return [key, throws.whole(least, most)];
        return [key, value === "false" ? false : value];
    });
    return Object.fromEntries(all);
}
