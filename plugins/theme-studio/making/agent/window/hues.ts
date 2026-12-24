// The colors by which the kinds of files and the places in a window are told apart: Glint's own, or the theme's for
// each hue, and all of them as soft as the theme has them, or in one color.

import { hexOf, type Rgb, rgbOf } from "../../color.ts";
import { paletteOf } from "../../theme.ts";
import type { Frame } from "./frame.ts";
import type { Tone } from "./tones.ts";

/** What is said about each hue of a theme: up to where on the wheel it goes, in degrees. */
const HUES = [
    [12, "red"],
    [42, "orange"],
    [62, "yellow"],
    [165, "green"],
    [195, "teal"],
    [226, "blue"],
    [285, "purple"],
    [335, "pink"],
    [360, "red"],
] as const;

/** The color of each kind of file in the light and in the dark. Text has the one of quiet words. */
const KINDS: Readonly<Record<string, readonly [string, string]>> = {
    image: ["#0ea5e9", "#0ea5e9"],
    video: ["#8b5cf6", "#8b5cf6"],
    audio: ["#ec4899", "#ec4899"],
    archive: ["#d97706", "#f59e0b"],
    pdf: ["#ef4444", "#ef4444"],
    document: ["#2563eb", "#60a5fa"],
    sheet: ["#16a34a", "#22c55e"],
    slides: ["#f97316", "#f97316"],
    code: ["#10b981", "#10b981"],
};
const PLACES: Readonly<Record<string, string>> = {
    home: "#e5a02c",
    recent: "#8b5cf6",
    gallery: "#d946ef",
    desktop: "#0ea5e9",
    documents: "#3b82f6",
    downloads: "#10b981",
    pictures: "#f43f5e",
    music: "#f97316",
    videos: "#6366f1",
    drive: "#64748b",
    bin: "#64748b",
};

/** A color as its hue in degrees, how much of it there is, and how light it is, the two from 0 to 1. */
type Hsl = readonly [turn: number, much: number, light: number];

function hslOf(color: string): Hsl {
    const [r, g, b] = rgbOf(color);
    const [most, least] = [Math.max(r, g, b), Math.min(r, g, b)];
    const [spread, light] = [most - least, (most + least) / 2];
    if (spread === 0) return [0, 0, light];
    const sixth = most === r ? (g - b) / spread + 6 : most === g ? (b - r) / spread + 2 : (r - g) / spread + 4;
    return [(sixth % 6) * 60, spread / (1 - Math.abs(2 * light - 1)), light];
}

/** The color that is so. */
function ofHsl([turn, much, light]: Hsl): string {
    const spread = much * Math.min(light, 1 - light);
    const part = (nth: number) => {
        const at = (nth + turn / 30) % 12;
        return light - spread * Math.max(-1, Math.min(at - 3, 9 - at, 1));
    };
    return hexOf([part(0), part(8), part(4)] as unknown as Rgb);
}

/** What a thing is told apart by on a part of the window whose color is `usual` as Glint comes. */
export function toldOn({ look, tones }: Frame, tone: Tone, usual: string): string {
    const { style, theme, isDark } = look;
    const one: Record<string, string> = { two: tone.accent, one: tone.folder, ink: tone.text };
    if (one[style.tones]) return one[style.tones];
    // A light part of a dark window has the hues of the theme's light side.
    const palette = paletteOf(theme, tone.isDark === tones.files.isDark ? isDark : !isDark);
    const [turn, much] = hslOf(usual);
    const key = much < 0.4 ? undefined : HUES.find(([end]) => turn < end)?.[1];
    return softened((key && palette[key]) ?? usual, style.tones, tone.isDark);
}

/** A color as soft as a theme has those that things are told apart by. */
function softened(color: string, tones: string, isDark: boolean): string {
    const [turn, much] = hslOf(color);
    if (much <= 0.18) return color;
    if (tones === "pastel") return ofHsl([turn, 0.62, isDark ? 0.76 : 0.68]);
    if (tones === "muted") return ofHsl([turn, 0.22, isDark ? 0.62 : 0.52]);
    return color;
}

/** The color of a kind of file, or of a folder. */
export function kindOn(frame: Frame, tone: Tone, kind: string): string {
    if (kind === "folder") return tone.folder;
    const usual = KINDS[kind]?.[tone.isDark ? 1 : 0];
    return toldOn(frame, tone, usual ?? tone.quiet);
}

/** The color of a place. */
export const placeOn = (frame: Frame, tone: Tone, place: string): string =>
    toldOn(frame, tone, PLACES[place] ?? PLACES.documents);

/** A color as the one part of a place's picture has it that isn't gray: bright, and still seen on that. */
export function jewelOf(color: string, isDark: boolean): string {
    const [turn, much] = hslOf(color);
    if (much < 0.18) return ofHsl([turn, Math.min(much, 0.14), isDark ? 0.72 : 0.44]);
    const [yellow, blue] = [turn >= 40 && turn < 187, turn >= 202 && turn < 281];
    const light = isDark ? (yellow ? 0.65 : blue ? 0.72 : 0.68) : yellow ? 0.41 : blue ? 0.5 : 0.46;
    return ofHsl([turn, Math.min(isDark ? 0.86 : 0.88, Math.max(much, isDark ? 0.6 : 0.62)), light]);
}

/** A color as a file in Glint's own look has it: never pale, so that its white sign is seen. */
export function bodyOf(color: string): string {
    const [turn, much, light] = hslOf(color);
    if (much < 0.18) return ofHsl([turn, Math.min(much, 0.14), 0.5]);
    const most = turn >= 36 && turn <= 72 ? 0.47 : 0.56;
    return ofHsl([turn, Math.min(0.92, Math.max(0.62, much)), Math.min(most, Math.max(0.46, light))]);
}
