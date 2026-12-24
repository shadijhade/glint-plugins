// What other programs look like in the colors of a theme, as small drawings: each is made from the very file that goes to
// the program, so what is seen here is what one has there.

import { inkOn } from "./check.ts";
import { colorsOf, contrast, hexOf, middle, readable } from "./color.ts";
import { box, disc, filled, lined, moved } from "./poster/look.ts";
import { say as written, wideOf } from "./poster/words.ts";
import type { Seen } from "./theme.ts";

/** How large they are drawn. They can be shown at twice of it. */
const [WIDE, HIGH] = [320, 200];

/** The font of programs in which all letters are as wide as each other, and how wide that is where its size is 1. */
const CODE = "Consolas";
const LETTER = wideOf("a", CODE);

/** A piece of a line, and the name of its color. */
type Piece = readonly [color: string, text: string];

/** What a program looks like with the file `text`, for a theme whose colors are `seen`. */
export function screenOf(form: string, text: string, seen: Seen): string {
    const drawn = (SCREENS[form] ?? palette)(text, seen);
    return (
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDE} ${HIGH}" width="${WIDE * 2}" height="${HIGH * 2}">` +
        `${drawn}</svg>`
    );
}

const SCREENS: Readonly<Record<string, (text: string, seen: Seen) => string>> = {
    terminal,
    alacritty: terminal,
    vscode: editor,
    obsidian: notes,
    css: website,
};

/** The colors that a file names, by the names it has for them: in JSON, TOML, YAML or a style sheet. */
function named(text: string): (name: string) => string {
    const all = [...text.matchAll(/([\w.-]+)"?\s*[:=]\s*"?(#[\da-f]{6})\b/gi)].map(([, name, color]) => [name, color]);
    const colors = new Map(all.toReversed().map(([name, color]) => [name.replace(/^--/, ""), color]));
    return (name) => colors.get(name) ?? "#888888";
}

/** Lines of code, the first of them on `y`. */
function code(lines: readonly (readonly Piece[])[], x: number, y: number, color: (name: string) => string): string {
    const [size, step] = [10.5, 15.5];
    return lines
        .flatMap((line, row) => {
            let at = x;
            return line.map(([name, text]) => {
                // A drawing leaves out the spaces that a text begins with.
                const from = at + (text.length - text.trimStart().length) * LETTER * size;
                at += text.length * LETTER * size;
                return written(text.trim(), from, y + row * step, { size, color: color(name), font: CODE });
            });
        })
        .join("");
}

/** A word in a window's own letters. */
const word = (text: string, x: number, y: number, color: string, size = 9.5, weight = 400): string =>
    written(text, x, y, { size, color, weight });

/** A line that stands for words. */
const bar = (x: number, y: number, wide: number, color: string, much = 1): string =>
    box(x, y, wide, 5, 2.5, filled(color, much));

// ---------------------------------------------------------------------------------------------------- The programs

const TERMINAL: readonly (readonly Piece[])[] = [
    [
        ["green", "studio"],
        ["blue", " ~/themes "],
        ["foreground", "> git status"],
    ],
    [["foreground", "On branch main"]],
    [["green", "  new file: harbor.json"]],
    [["yellow", "  modified: night.json"]],
    [["red", "  deleted: gray.json"]],
    [
        ["green", "studio"],
        ["blue", " ~/themes "],
        ["foreground", "> ls"],
    ],
    [
        ["blue", "scenes  "],
        ["cyan", "poster.svg  "],
        ["purple", "rain.png  "],
        ["foreground", "notes.md"],
    ],
];

const INKS = ["black", "red", "green", "yellow", "blue", "purple", "cyan", "white"];

function terminal(text: string): string {
    const of = named(text);
    // What Windows Terminal calls purple is magenta elsewhere, and bright colors stand in a table of their own there.
    const color = (name: string) => (/^magenta = /m.test(text) && name === "purple" ? of("magenta") : of(name));
    const [ground, ink] = [of("background"), of("foreground")];
    const blocks = INKS.map((name, at) => box(14 + at * 22, 176, 22, 12, 0, filled(color(name))));
    return (
        box(0, 0, WIDE, HIGH, 0, filled(ground)) +
        box(0, 0, WIDE, 24, 0, filled(ink, 0.08)) +
        word("Terminal", 14, 16, ink) +
        code(TERMINAL, 14, 44, color) +
        blocks.join("")
    );
}

const PROGRAM: readonly (readonly Piece[])[] = [
    [["comment", "// The light of every hour"]],
    [
        ["keyword", "import "],
        ["text", "{ glow } "],
        ["keyword", "from "],
        ["string", '"./sky"'],
    ],
    [],
    [
        ["keyword", "export class "],
        ["entity.name.type", "Lamp "],
        ["text", "{"],
    ],
    [
        ["variable.other.property", "  hours"],
        ["text", " = "],
        ["constant.numeric", "24"],
        ["text", ";"],
    ],
    [
        ["entity.name.function", "  shine"],
        ["text", "("],
        ["variable.parameter", "at"],
        ["text", ") {"],
    ],
    [
        ["keyword", "    return "],
        ["entity.name.function", "glow"],
        ["text", "(at, "],
        ["string", '"warm"'],
        ["text", ");"],
    ],
    [["text", "  }"]],
];

function editor(file: string): string {
    const { colors, tokenColors } = JSON.parse(file);
    const color = (scope: string): string =>
        tokenColors.find((token: { scope: string[] }) => token.scope.includes(scope))?.settings.foreground ??
        colors["editor.foreground"];
    const [side, line] = [colors["sideBar.background"], colors["sideBar.border"]];
    const names = [colors["gitDecoration.modifiedResourceForeground"], colors["sideBar.foreground"]];
    const rows = [64, 46, 56, 38, 52].map((wide, at) => bar(44, 50 + at * 17, wide, names[Math.min(1, at % 3)], 0.6));
    const icons = [18, 42, 66].map((y, at) => {
        return box(8, y, 12, 12, 3, lined(colors["activityBar.foreground"], 1.5, at > 0 ? 0.4 : 1));
    });
    const numbers = PROGRAM.map((_, row) => {
        const color = colors[row === 6 ? "editorLineNumber.activeForeground" : "editorLineNumber.foreground"];
        return written(String(row + 1), 130, 49 + row * 15.5, { size: 9, color, font: CODE });
    });
    return (
        box(0, 0, WIDE, HIGH, 0, filled(colors["editor.background"])) +
        box(0, 0, 28, HIGH, 0, filled(colors["activityBar.background"])) +
        box(28, 0, 90, HIGH, 0, filled(side)) +
        box(117.5, 0, 1, HIGH, 0, filled(line)) +
        box(0, 17, 2, 14, 0, filled(colors["activityBar.activeBorder"])) +
        box(28, 80, 90, 15, 0, filled(colors["list.activeSelectionBackground"])) +
        icons.join("") +
        word("Explorer", 40, 30, colors["sideBar.foreground"]) +
        rows.join("") +
        box(118.5, 0, 202, 24, 0, filled(colors["editorGroupHeader.tabsBackground"])) +
        box(118.5, 0, 66, 24, 0, filled(colors["tab.activeBackground"])) +
        box(118.5, 0, 66, 1.5, 0, filled(colors["tab.activeBorderTop"])) +
        word("lamp.ts", 131, 16, colors["tab.activeForeground"]) +
        box(118.5, 130, 202, 15, 0, filled(colors["editor.foreground"], 0.06)) +
        numbers.join("") +
        code(PROGRAM, 144, 49, color) +
        box(0, 186, WIDE, 14, 0, filled(colors["statusBar.background"])) +
        box(0, 186, 22, 14, 0, filled(colors["statusBarItem.remoteBackground"])) +
        word("main", 28, 196, colors["statusBar.foreground"], 8)
    );
}

function notes(text: string, { sheet }: Seen): string {
    // A file for both has the light side first, and the other one is seen here in the dark.
    const sides = text.split(/^(?=\.theme-)/m);
    const of = named(sides.find((side) => side.includes(`--background-primary: ${sheet};`)) ?? text);
    const [ink, quiet, side] = ["text-normal", "text-muted", "nav-item-color"].map(of);
    const rows = [58, 44, 62, 36, 50, 40].map((wide, at) => {
        return bar(16, 46 + at * 18, wide, at === 1 ? of("nav-item-color-active") : side, 0.6);
    });
    return (
        box(0, 0, WIDE, HIGH, 0, filled(of("background-primary"))) +
        box(0, 0, 96, HIGH, 0, filled(of("background-secondary"))) +
        box(96, 0, WIDE - 96, 26, 0, filled(of("tab-container-background"))) +
        box(104, 6, 76, 20, 5, filled(of("background-primary"))) +
        box(104, 18, 76, 8, 0, filled(of("background-primary"))) +
        word("Harbor", 114, 18, ink) +
        word("Notes", 16, 28, side, 9.5, 600) +
        box(8, 57, 80, 18, 4, filled(of("nav-item-background-active"))) +
        rows.join("") +
        word("Harbor", 114, 58, of("h1-color"), 19, 700) +
        word("The boats come back at six.", 114, 80, ink, 10.5) +
        word("Lanterns and nets", 126, 100, of("link-color"), 10.5) +
        disc(117, 96.5, 2, filled(quiet)) +
        word("Salt, tar and rope", 126, 117, ink, 10.5) +
        disc(117, 113.5, 2, filled(quiet)) +
        box(114, 130, 190, 24, 4, filled(of("code-background"))) +
        written("tide = 6.4", 122, 146, { size: 10, color: of("color-cyan"), font: CODE }) +
        box(114, 166, 44, 16, 8, filled(of("interactive-accent"), 0.2)) +
        word("#coast", 122, 177.5, of("text-accent"), 9) +
        box(166, 166, 38, 16, 8, filled(of("color-green"), 0.2)) +
        word("#calm", 173, 177.5, of("color-green"), 9)
    );
}

function website(_: string, seen: Seen): string {
    const accent = middle(seen.accent);
    const on = (ground: string) => readable(seen[inkOn(seen, ground)], colorsOf(ground));
    const ink = on(seen.window);
    const signs = [seen.red, seen.yellow, seen.green, seen.blue];
    const cards = [0, 1, 2].map((at) =>
        moved(
            20 + at * 97,
            112,
            1,
            box(0, 0, 86, 74, 8, `${filled(seen.sheet)} stroke="${seen.line}"`) +
                box(10, 10, 20, 20, 5, filled(signs[at])) +
                bar(10, 40, 50, seen.text, 0.8) +
                bar(10, 52, 64, seen.quiet, 0.6) +
                bar(10, 61, 42, seen.quiet, 0.6),
        ),
    );
    const [from, to = from] = colorsOf(seen.window);
    const way = `<linearGradient id="way" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${from}"/>`;
    return (
        `<defs>${way}<stop offset="1" stop-color="${to}"/></linearGradient></defs>` +
        box(0, 0, WIDE, HIGH, 0, 'fill="url(#way)"') +
        box(0, 0, WIDE, 26, 0, filled(middle(seen.title))) +
        disc(20, 13, 5, filled(accent)) +
        [200, 238, 276].map((x) => bar(x, 10.5, 26, on(seen.title), 0.6)).join("") +
        word("Fresh air", 20, 58, ink, 24, 700) +
        bar(20, 68, 130, ink, 0.6) +
        box(20, 82, 62, 20, 6, filled(accent)) +
        word("Come in", 32, 95.5, on(accent), 9.5, 600) +
        box(90, 82, 54, 20, 6, lined(accent, 1.2)) +
        word("Read on", 99, 95.5, readable(accent, [middle(seen.window)]), 9.5) +
        cards.join("")
    );
}

/** The colors of a file one after another, as a box of paints. */
function palette(text: string, seen: Seen): string {
    const parts = [...text.matchAll(/^\s*(\d+)\s+(\d+)\s+(\d+)\t/gm)].map(([, ...all]) => {
        const [red, green, blue] = all.map((part) => Number(part) / 255);
        return hexOf([red, green, blue]);
    });
    const colors = [...new Set([...parts, ...(text.match(/#[\da-f]{6}\b/gi) ?? [])])].slice(0, 32);
    const across = colors.length > 16 ? 8 : 4;
    const down = Math.ceil(colors.length / across);
    const [wide, high] = [(WIDE - 24) / across, (HIGH - 24) / down];
    const ground = seen.sheet;
    const boxes = colors.map((color, at) => {
        const [x, y] = [12 + (at % across) * wide, 12 + Math.floor(at / across) * high];
        const edge = contrast(color, ground) < 1.15 ? ` stroke="${seen.line}"` : "";
        return (
            box(x + 3, y + 3, wide - 6, high - 6, 6, `${filled(color)}${edge}`) +
            (across === 4 ? word(color, x + 11, y + high - 11, readable(ground, [color]), 8.5) : "")
        );
    });
    return box(0, 0, WIDE, HIGH, 0, filled(ground)) + boxes.join("");
}
