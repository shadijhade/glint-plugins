// The colors of a theme for other programs: the text of a file for each of them, ready to be put where it belongs.

import { inkOn } from "./check.ts";
import { changed, colorsOf, contrast, eachOf, fillOf, middle, mixed, readable, rgbOf } from "./color.ts";
import { FILLS, type Palette, paletteOf, type Seen, SIGNS, type Theme } from "./theme.ts";

/** A program that a theme can be taken along to. */
export interface Form {
    id: string;
    label: string;
    /** What the file is called there, which can also stand after the name of the theme. */
    file: string;
    /** The file for `theme`, of which all colors of one side are `seen`, and all of the `other` one too if they are known. */
    write(theme: Theme, seen: Seen, isDark: boolean, other?: Seen): string;
}

/** The programs and formats that a theme can be taken along to. */
export const FORMS: readonly Form[] = [
    { id: "terminal", label: "Windows Terminal", file: "windows-terminal.json", write: forTerminal },
    { id: "vscode", label: "VS Code", file: "color-theme.json", write: forCode },
    { id: "css", label: "CSS for a web page", file: "theme.css", write: forCss },
    { id: "base16", label: "Base16", file: "base16.yaml", write: forBase16 },
    { id: "alacritty", label: "Alacritty", file: "alacritty.toml", write: forAlacritty },
    { id: "gimp", label: "GIMP and Inkscape", file: "palette.gpl", write: forGimp },
    { id: "obsidian", label: "Obsidian", file: "obsidian.css", write: forObsidian },
    { id: "tokens", label: "Figma and other design tools", file: "tokens.json", write: forDesign },
];

/** The colors that are of use elsewhere, and what they are for. */
const COLORS: readonly (readonly [key: string, label: string])[] = [
    ["window", "Window"],
    ["title", "Title bar"],
    ["sidebar", "Sidebar"],
    ["head", "Head"],
    ["toolbar", "Toolbar"],
    ["sheet", "Background"],
    ["panel", "Menus"],
    ["card", "Cards"],
    ["preview", "Preview"],
    ["text", "Text"],
    ["quiet", "Quiet text"],
    ["line", "Lines"],
    ["accent", "Accent"],
    ["selection", "Selection"],
    ["glow", "Glow"],
    ["folder", "Folders"],
    ["red", "Red"],
    ["orange", "Orange"],
    ["yellow", "Yellow"],
    ["green", "Green"],
    ["teal", "Teal"],
    ["blue", "Blue"],
    ["purple", "Purple"],
    ["pink", "Pink"],
];

const json = (value: unknown): string => `${JSON.stringify(value, null, 4)}\n`;

/** A text on one line, which is what a name is anywhere. */
const oneLine = (text: string): string => text.replace(/[\p{Cc}\p{Zl}\p{Zp}\s]+/gu, " ").trim();

const nameOf = (theme: Theme): string => oneLine(theme.name) || "Glint";

const authorOf = (theme: Theme): string => oneLine(theme.author ?? "");

/** What a file says of itself at the top: "Night Drive by Ada, a theme for Glint". */
const titleOf = (theme: Theme): string =>
    `${nameOf(theme)}${authorOf(theme) && ` by ${authorOf(theme)}`}, a theme for Glint`;

/** `color` as something so light or dark that a word in it is read on the files. */
const asText = (color: string, { sheet }: Seen): string => readable(middle(color), [sheet]);

/** Whether all that is written on the files can be read on `ground`: other programs write it in the same colors there. */
const reads = (ground: string, seen: Seen): boolean =>
    contrast(seen.text, ground) >= 4.5 &&
    ["quiet", "accent", ...SIGNS].every((key) => contrast(asText(seen[key], seen), ground) >= 3);

/** As much of the selection's color as leaves what is selected readable, for programs that write that as before. */
function behind(seen: Seen): string {
    const color = middle(seen.selection);
    const steps = Array.from({ length: 22 }, (_, at) => mixed(seen.sheet, color, 1 - at / 24));
    return steps.find((ground) => reads(ground, seen)) ?? mixed(seen.sheet, color, 0.12);
}

/** The ground of fields and of code: the cards' own, unless words need another color there. */
const fieldOf = (seen: Seen): string => (reads(seen.card, seen) ? seen.card : mixed(seen.sheet, seen.text, 0.05));

/** `color` a step further from the ground that it is on. */
const stronger = (color: string, isDark: boolean, step = 0.07): string =>
    changed(color, ({ l }) => ({ l: l + (isDark ? step : -step) }));

/** The text that is read on `ground`, light or dark. */
const on = (ground: string, seen: Seen): string => readable(seen[inkOn(seen, ground)], colorsOf(ground));

/** `color` with so much of it that something behind it is still seen, from 0 to 1. */
const faint = (color: string, much: number): string =>
    `${color}${Math.round(much * 255)
        .toString(16)
        .padStart(2, "0")}`;

// ---------------------------------------------------------------------------------------------------- Terminals

/** The colors of a terminal, by the names that most of them have for these. The second of each is the bright one. */
function terminalOf(seen: Seen, isDark: boolean): Record<string, readonly [normal: string, bright: string]> {
    const { sheet, text, quiet } = seen;
    const both = (color: string, bright = stronger(asText(color, seen), isDark)) =>
        [asText(color, seen), asText(bright, seen)] as const;
    return {
        black: [isDark ? mixed(sheet, text, 0.12) : text, asText(quiet, seen)],
        red: both(seen.red),
        green: both(seen.green),
        yellow: both(seen.yellow),
        blue: both(seen.blue),
        magenta: both(seen.purple, seen.pink),
        cyan: both(seen.teal),
        white: isDark
            ? [mixed(text, sheet, 0.15), stronger(text, true)]
            : [mixed(sheet, text, 0.14), stronger(sheet, true)],
    };
}

function forTerminal(theme: Theme, seen: Seen, isDark: boolean): string {
    const all = Object.entries(terminalOf(seen, isDark)).map(([name, colors]) => {
        return [name === "magenta" ? "purple" : name, ...colors] as const;
    });
    return json({
        name: nameOf(theme),
        background: seen.sheet,
        foreground: seen.text,
        cursorColor: middle(seen.accent),
        selectionBackground: middle(seen.selection),
        ...Object.fromEntries(all.map(([name, normal]) => [name, normal])),
        ...Object.fromEntries(
            all.map(([name, , bright]) => [`bright${name[0].toUpperCase()}${name.slice(1)}`, bright]),
        ),
    });
}

function forAlacritty(theme: Theme, seen: Seen, isDark: boolean): string {
    const all = Object.entries(terminalOf(seen, isDark));
    const table = (name: string, colors: readonly (readonly [string, string])[]) =>
        [`[colors.${name}]`, ...colors.map(([key, color]) => `${key} = "${color}"`), ""].join("\n");
    const accent = middle(seen.accent);
    return [
        `# ${titleOf(theme)}\n`,
        table("primary", [
            ["background", seen.sheet],
            ["foreground", seen.text],
        ]),
        table("cursor", [
            ["text", on(accent, seen)],
            ["cursor", accent],
        ]),
        table("selection", [
            ["text", on(seen.selection, seen)],
            ["background", middle(seen.selection)],
        ]),
        table(
            "normal",
            all.map(([name, [normal]]) => [name, normal]),
        ),
        table(
            "bright",
            all.map(([name, [, bright]]) => [name, bright]),
        ),
    ].join("\n");
}

/** Sixteen colors in the order that base16 has them: the grounds and the text from the back to the front, then the signs. */
function forBase16(theme: Theme, seen: Seen, isDark: boolean): string {
    const { sheet, text, quiet } = seen;
    const as = (key: string) => asText(seen[key], seen);
    const colors = [
        sheet,
        mixed(sheet, text, 0.07),
        behind(seen),
        readable(mixed(quiet, sheet, 0.2), [sheet]),
        asText(quiet, seen),
        text,
        stronger(text, isDark, 0.04),
        stronger(text, isDark, 0.08),
        ...["red", "orange", "yellow", "green", "teal", "blue", "purple", "pink"].map(as),
    ];
    const lines = [
        `system: "base16"`,
        `name: ${JSON.stringify(nameOf(theme))}`,
        `author: ${JSON.stringify(authorOf(theme))}`,
        `variant: "${isDark ? "dark" : "light"}"`,
        "palette:",
        ...colors.map((color, at) => `  base0${at.toString(16).toUpperCase()}: "${color}"`),
    ];
    return `${lines.join("\n")}\n`;
}

// ---------------------------------------------------------------------------------------------------- Visual Studio Code

function forCode(theme: Theme, seen: Seen, isDark: boolean): string {
    return json({
        $schema: "vscode://schemas/color-theme",
        name: nameOf(theme),
        ...(authorOf(theme) && { author: authorOf(theme) }),
        type: isDark ? "dark" : "light",
        semanticHighlighting: true,
        colors: { ...windowOfCode(seen, isDark), ...editorOfCode(seen, isDark), ...terminalOfCode(seen, isDark) },
        tokenColors: tokensOfCode(seen),
    });
}

/** All around the editor. */
function windowOfCode(seen: Seen, isDark: boolean): Record<string, string> {
    const { sheet, panel, text, quiet, line } = seen;
    const [title, sidebar, status, selection, accent] = [
        seen.title,
        seen.sidebar,
        seen.toolbar,
        seen.selection,
        seen.accent,
    ].map(middle);
    const window = middle(seen.window);
    const hovered = faint(text, 0.06);
    const calm = (ground: string) => mixed(on(ground, seen), ground, 0.35);
    const beside = (color: string) => readable(color, [sidebar]);
    return {
        focusBorder: accent,
        foreground: text,
        descriptionForeground: quiet,
        disabledForeground: mixed(quiet, sheet, 0.3),
        errorForeground: asText(seen.red, seen),
        "icon.foreground": text,
        "widget.border": line,
        "textLink.foreground": asText(accent, seen),
        "textLink.activeForeground": stronger(asText(accent, seen), isDark),
        "textCodeBlock.background": fieldOf(seen),
        "button.background": accent,
        "button.foreground": on(accent, seen),
        "button.hoverBackground": stronger(accent, isDark, 0.04),
        "button.secondaryBackground": mixed(sheet, text, 0.14),
        "button.secondaryForeground": text,
        "badge.background": accent,
        "badge.foreground": on(accent, seen),
        "progressBar.background": accent,
        "input.background": fieldOf(seen),
        "input.foreground": text,
        "input.border": line,
        "input.placeholderForeground": quiet,
        "inputOption.activeBorder": accent,
        "inputOption.activeBackground": faint(accent, 0.25),
        "checkbox.background": fieldOf(seen),
        "checkbox.border": line,
        "dropdown.background": panel,
        "dropdown.foreground": on(panel, seen),
        "dropdown.border": line,
        "scrollbarSlider.background": faint(text, 0.16),
        "scrollbarSlider.hoverBackground": faint(text, 0.26),
        "scrollbarSlider.activeBackground": faint(text, 0.34),
        "list.activeSelectionBackground": selection,
        "list.activeSelectionForeground": on(selection, seen),
        "list.inactiveSelectionBackground": faint(text, 0.12),
        "list.hoverBackground": hovered,
        "list.highlightForeground": asText(accent, seen),
        "tree.indentGuidesStroke": line,
        "titleBar.activeBackground": title,
        "titleBar.activeForeground": on(title, seen),
        "titleBar.inactiveBackground": title,
        "titleBar.inactiveForeground": calm(title),
        "titleBar.border": line,
        "activityBar.background": sidebar,
        "activityBar.foreground": on(sidebar, seen),
        "activityBar.inactiveForeground": calm(sidebar),
        "activityBar.activeBorder": accent,
        "activityBar.border": line,
        "activityBarBadge.background": accent,
        "activityBarBadge.foreground": on(accent, seen),
        "sideBar.background": sidebar,
        "sideBar.foreground": on(sidebar, seen),
        "sideBar.border": line,
        "sideBarTitle.foreground": on(sidebar, seen),
        "sideBarSectionHeader.background": sidebar,
        "sideBarSectionHeader.foreground": calm(sidebar),
        "editorGroup.border": line,
        "editorGroupHeader.tabsBackground": window,
        "editorGroupHeader.tabsBorder": line,
        "tab.activeBackground": sheet,
        "tab.activeForeground": text,
        "tab.activeBorderTop": accent,
        "tab.inactiveBackground": window,
        "tab.inactiveForeground": calm(window),
        "tab.border": line,
        "breadcrumb.foreground": quiet,
        "breadcrumb.focusForeground": text,
        "panel.background": sheet,
        "panel.border": line,
        "panelTitle.activeForeground": text,
        "panelTitle.activeBorder": accent,
        "panelTitle.inactiveForeground": quiet,
        "statusBar.background": status,
        "statusBar.foreground": on(status, seen),
        "statusBar.border": line,
        "statusBar.noFolderBackground": status,
        "statusBar.debuggingBackground": seen.orange,
        "statusBar.debuggingForeground": on(seen.orange, seen),
        "statusBarItem.remoteBackground": accent,
        "statusBarItem.remoteForeground": on(accent, seen),
        "menu.background": panel,
        "menu.foreground": on(panel, seen),
        "menu.selectionBackground": selection,
        "menu.selectionForeground": on(selection, seen),
        "menu.separatorBackground": line,
        "menu.border": line,
        "notifications.background": panel,
        "notifications.foreground": on(panel, seen),
        "notifications.border": line,
        "quickInput.background": panel,
        "quickInput.foreground": on(panel, seen),
        "quickInputList.focusBackground": selection,
        "quickInputList.focusForeground": on(selection, seen),
        "pickerGroup.border": line,
        "pickerGroup.foreground": asText(accent, seen),
        "gitDecoration.addedResourceForeground": beside(seen.green),
        "gitDecoration.untrackedResourceForeground": beside(seen.teal),
        "gitDecoration.modifiedResourceForeground": beside(seen.yellow),
        "gitDecoration.deletedResourceForeground": beside(seen.red),
        "gitDecoration.conflictingResourceForeground": beside(seen.purple),
        "gitDecoration.ignoredResourceForeground": calm(sidebar),
        ...Object.fromEntries(
            ["red", "orange", "yellow", "green", "blue", "purple"].map((key) => [`charts.${key}`, seen[key]]),
        ),
    };
}

/** The editor itself and what opens in it. */
function editorOfCode(seen: Seen, isDark: boolean): Record<string, string> {
    const { sheet, panel, text, quiet, line } = seen;
    const [accent, selection] = [middle(seen.accent), middle(seen.selection)];
    const brackets = ["yellow", "purple", "blue", "orange", "teal", "pink"].map((key, at) => {
        return [`editorBracketHighlight.foreground${at + 1}`, asText(seen[key], seen)];
    });
    return {
        "editor.background": sheet,
        "editor.foreground": text,
        "editorCursor.foreground": accent,
        "editorLineNumber.foreground": mixed(quiet, sheet, 0.3),
        "editorLineNumber.activeForeground": text,
        "editor.selectionBackground": behind(seen),
        "editor.inactiveSelectionBackground": faint(behind(seen), 0.6),
        "editor.selectionHighlightBackground": faint(accent, 0.18),
        "editor.wordHighlightBackground": faint(accent, 0.14),
        "editor.wordHighlightStrongBackground": faint(accent, 0.22),
        "editor.findMatchBackground": faint(seen.yellow, 0.5),
        "editor.findMatchHighlightBackground": faint(seen.yellow, 0.25),
        "editor.lineHighlightBackground": faint(text, 0.04),
        "editorWhitespace.foreground": line,
        "editorIndentGuide.background1": line,
        "editorIndentGuide.activeBackground1": quiet,
        "editorRuler.foreground": line,
        "editorBracketMatch.background": faint(accent, 0.15),
        "editorBracketMatch.border": accent,
        ...Object.fromEntries(brackets),
        "editorLink.activeForeground": asText(accent, seen),
        "editorCodeLens.foreground": quiet,
        "editorError.foreground": seen.red,
        "editorWarning.foreground": seen.orange,
        "editorInfo.foreground": seen.blue,
        "editorHint.foreground": seen.teal,
        "editorGutter.addedBackground": seen.green,
        "editorGutter.modifiedBackground": seen.blue,
        "editorGutter.deletedBackground": seen.red,
        "diffEditor.insertedTextBackground": faint(seen.green, 0.2),
        "diffEditor.removedTextBackground": faint(seen.red, 0.2),
        "editorWidget.background": panel,
        "editorWidget.foreground": on(panel, seen),
        "editorWidget.border": line,
        "editorSuggestWidget.background": panel,
        "editorSuggestWidget.border": line,
        "editorSuggestWidget.selectedBackground": selection,
        "editorSuggestWidget.selectedForeground": on(selection, seen),
        "editorSuggestWidget.highlightForeground": asText(accent, seen),
        "editorHoverWidget.background": panel,
        "editorHoverWidget.border": line,
        "minimap.background": sheet,
        "peekView.border": accent,
        "peekViewEditor.background": fieldOf(seen),
        "peekViewResult.background": panel,
        "editorStickyScroll.background": sheet,
        "editorOverviewRuler.border": isDark ? faint(text, 0) : line,
    };
}

function terminalOfCode(seen: Seen, isDark: boolean): Record<string, string> {
    const all = Object.entries(terminalOf(seen, isDark)).flatMap(([name, [normal, bright]]) => {
        const large = `${name[0].toUpperCase()}${name.slice(1)}`;
        return [
            [`terminal.ansi${large}`, normal],
            [`terminal.ansiBright${large}`, bright],
        ];
    });
    return {
        "terminal.background": seen.sheet,
        "terminal.foreground": seen.text,
        "terminal.selectionBackground": behind(seen),
        "terminalCursor.foreground": middle(seen.accent),
        ...Object.fromEntries(all),
    };
}

/** What code and writing are colored in: the scopes of a grammar, the color, and how the letters are. */
const TOKENS: readonly (readonly [scope: string, color: string, style?: string])[] = [
    ["comment, punctuation.definition.comment", "quiet", "italic"],
    ["string, punctuation.definition.string", "green"],
    ["string.regexp, constant.character.escape, constant.other.placeholder", "pink"],
    ["constant.numeric, constant.language, constant.character, constant.other, support.constant", "orange"],
    ["keyword, storage, storage.type, storage.modifier, keyword.operator.new", "purple"],
    ["keyword.operator, punctuation, meta.brace", "text"],
    ["entity.name.function, support.function, meta.function-call.generic, variable.function", "blue"],
    ["entity.name.type, entity.name.class, entity.other.inherited-class, support.type, support.class", "yellow"],
    ["variable, variable.other.readwrite, meta.object-literal.key", "text"],
    ["variable.parameter", "orange", "italic"],
    ["variable.other.property, variable.other.object.property, support.type.property-name", "teal"],
    ["variable.language, support.variable", "red", "italic"],
    ["entity.name.tag, punctuation.definition.tag", "red"],
    ["entity.other.attribute-name", "orange"],
    ["entity.name.function.decorator, meta.decorator, entity.name.function.macro", "teal"],
    ["markup.heading, entity.name.section", "accent", "bold"],
    ["markup.bold", "text", "bold"],
    ["markup.italic", "text", "italic"],
    ["markup.underline.link, string.other.link", "blue", "underline"],
    ["markup.inline.raw, markup.fenced_code.block", "teal"],
    ["markup.quote", "quiet", "italic"],
    ["markup.inserted", "green"],
    ["markup.deleted", "red"],
    ["markup.changed", "yellow"],
    ["invalid", "red", "underline"],
];

const tokensOfCode = (seen: Seen) =>
    TOKENS.map(([scope, color, style]) => ({
        scope: scope.split(", "),
        settings: { foreground: asText(seen[color], seen), ...(style && { fontStyle: style }) },
    }));

// ---------------------------------------------------------------------------------------------------- Style sheets

/** The colors of each side that `theme` is seen on. Of the side that isn't `seen` they are as near as can be told. */
function sidesOf(theme: Theme, seen: Seen, isDark: boolean, known?: Seen): { isDark: boolean; seen: Seen }[] {
    if (theme.mode === "light" || theme.mode === "dark") return [{ isDark, seen }];
    const other = { isDark: !isDark, seen: known ?? otherOf(paletteOf(theme, !isDark), seen, !isDark) };
    return isDark ? [other, { isDark, seen }] : [{ isDark, seen }, other];
}

/** What a side has that the theme names these colors of. For the others it has those of the other side as it needs them. */
function otherOf(named: Palette, seen: Seen, isDark: boolean): Seen {
    const [window, own, ink] = isDark ? ["#1a181d", "#232127", "#f3f1f5"] : ["#f1eef4", "#ffffff", "#1f1b24"];
    const sheet = named.sheet ?? (named.window ? mixed(middle(named.window), "#ffffff", 0.06) : own);
    const text = named.text ?? readable(ink, [sheet], 7);
    const accent = named.accent ?? eachOf(seen.accent, (color) => readable(color, [sheet], 3));
    const onWindow = Object.fromEntries(["window", "title", "sidebar"].map((key) => [key, named.window ?? window]));
    const onSheet = Object.fromEntries(["head", "toolbar", "panel", "preview"].map((key) => [key, sheet]));
    const signs = [...SIGNS, "folder"].map((key) => [key, readable(seen[key], [sheet], key === "folder" ? 1.5 : 3)]);
    return {
        ...onWindow,
        ...onSheet,
        ...Object.fromEntries(signs),
        card: mixed(sheet, text, 0.05),
        quiet: readable(mixed(text, sheet, 0.35), [sheet]),
        line: mixed(sheet, text, 0.14),
        selection: mixed(sheet, middle(accent), 0.22),
        glow: accent,
        accent,
        ...named,
        sheet,
        text,
    };
}

/** A text as it can stand in a comment of a style sheet. */
const comment = (text: string): string => `/* ${text.replaceAll("*/", "* /")} */`;

function forCss(theme: Theme, seen: Seen, isDark: boolean, other?: Seen): string {
    const sides = sidesOf(theme, seen, isDark, other);
    const both = (pick: (seen: Seen) => string) => {
        const colors = sides.map((side) => pick(side.seen));
        return colors.length > 1 && colors[0] !== colors[1] ? `light-dark(${colors.join(", ")})` : colors[0];
    };
    const lines = COLORS.flatMap(([key]) => {
        const same = ["window", "sheet"].find((ground) => sides.every((side) => side.seen[ground] === side.seen[key]));
        if (same && same !== key) return [`--${key}: var(--${same});`];
        const one = `--${key}: ${both((seen) => (key === "selection" ? behind(seen) : middle(seen[key])))};`;
        const from = sides.map((side) => fillOf(side.seen[key])).find(({ to }) => to);
        if (!from) return [one];
        return [
            one,
            `--${key}-from: ${both((seen) => colorsOf(seen[key])[0])};`,
            `--${key}-to: ${both((seen) => colorsOf(seen[key]).at(-1) ?? "")};`,
            `--${key}-ground: linear-gradient(${from.at}deg, var(--${key}-from), var(--${key}-to));`,
        ];
    });
    const scheme = sides.map((side) => (side.isDark ? "dark" : "light")).join(" ");
    return [
        comment(titleOf(theme)),
        ":root {",
        ...[`color-scheme: ${scheme};`, ...lines].map((line) => `    ${line}`),
        "}\n",
    ].join("\n");
}

function forObsidian(theme: Theme, seen: Seen, isDark: boolean, other?: Seen): string {
    const blocks = sidesOf(theme, seen, isDark, other).map((side) => {
        const lines = Object.entries(obsidianOf(side.seen, side.isDark)).map(
            ([key, value]) => `    --${key}: ${value};`,
        );
        return [`.theme-${side.isDark ? "dark" : "light"} {`, ...lines, "}\n"].join("\n");
    });
    return [comment(titleOf(theme)), ...blocks].join("\n");
}

/** What Obsidian calls the colors of its window. */
function obsidianOf(seen: Seen, isDark: boolean): Record<string, string> {
    const { sheet, panel, text, quiet, line } = seen;
    const card = fieldOf(seen);
    const [accent, selection, sidebar, title, status] = ["accent", "selection", "sidebar", "title", "toolbar"].map(
        (key) => middle(seen[key]),
    );
    const names: Record<string, string> = { teal: "cyan" };
    const signs = SIGNS.flatMap((key) => {
        const name = `color-${names[key] ?? key}`;
        return [
            [name, asText(seen[key], seen)],
            [`${name}-rgb`, partsOf(asText(seen[key], seen)).join(", ")],
        ];
    });
    return {
        "background-primary": sheet,
        "background-primary-alt": card,
        "background-secondary": sidebar,
        "background-secondary-alt": mixed(sidebar, on(sidebar, seen), 0.05),
        "background-modifier-border": line,
        "background-modifier-hover": faint(text, 0.07),
        "background-modifier-form-field": card,
        "text-normal": text,
        "text-muted": quiet,
        "text-faint": readable(mixed(quiet, sheet, 0.3), [sheet], 3),
        "text-accent": asText(accent, seen),
        "text-accent-hover": stronger(asText(accent, seen), isDark),
        "text-on-accent": on(accent, seen),
        "text-selection": faint(behind(seen), 0.8),
        "text-highlight-bg": faint(seen.yellow, 0.35),
        "interactive-normal": card,
        "interactive-hover": mixed(sheet, text, 0.1),
        "interactive-accent": accent,
        "interactive-accent-hover": stronger(accent, isDark, 0.04),
        "titlebar-background": title,
        "titlebar-background-focused": title,
        "titlebar-text-color-focused": on(title, seen),
        "tab-container-background": title,
        "nav-item-color": on(sidebar, seen),
        "nav-item-color-active": on(selection, seen),
        "nav-item-background-active": selection,
        "ribbon-background": sidebar,
        "status-bar-background": status,
        "status-bar-text-color": on(status, seen),
        "modal-background": panel,
        "code-background": card,
        "code-comment": quiet,
        "h1-color": text,
        "link-color": asText(accent, seen),
        ...Object.fromEntries(signs),
    };
}

// ---------------------------------------------------------------------------------------------------- Pictures and designs

/** Red, green and blue, each from 0 to 255. */
const partsOf = (color: string): number[] => rgbOf(color).map((part) => Math.round(part * 255));

/** All colors with a name for each, and both of a ground that has two. */
const listed = (seen: Seen): [key: string, label: string, color: string][] =>
    COLORS.flatMap(([key, label]): [string, string, string][] => {
        const colors = (FILLS as readonly string[]).includes(key) ? colorsOf(seen[key]) : [seen[key]];
        if (colors.length === 1) return [[key, label, colors[0]]];
        return colors.map((color, at) => [`${key}-${at + 1}`, `${label} ${at + 1}`, color]);
    });

function forGimp(theme: Theme, seen: Seen): string {
    const names = new Map<string, string[]>();
    for (const [, label, color] of listed(seen)) names.set(color, [...(names.get(color) ?? []), label]);
    const lines = [...names].map(([color, labels]) => {
        const parts = partsOf(color).map((part) => String(part).padStart(3));
        return `${parts.join(" ")}\t${labels.join(", ")}`;
    });
    return ["GIMP Palette", `Name: ${nameOf(theme)}`, "Columns: 8", `# ${titleOf(theme)}`, ...lines, ""].join("\n");
}

/** The colors as the W3C's community group for design tokens has them written. */
function forDesign(theme: Theme, seen: Seen): string {
    const tokens = listed(seen).map(([key, label, color]) => {
        const components = rgbOf(color).map((part) => Number(part.toFixed(4)));
        const value = { colorSpace: "srgb", components, alpha: 1, hex: color.toLowerCase() };
        return [key, { $type: "color", $value: value, $description: label }];
    });
    return json({ $description: titleOf(theme), color: Object.fromEntries(tokens) });
}
