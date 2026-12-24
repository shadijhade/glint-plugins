// The schemes of other terminals are found, each color in its place, and other texts have none.

import assert from "node:assert/strict";
import { test } from "node:test";
import { schemeIn } from "../making/schemes.ts";

const schemeOf = (text: string) => JSON.parse(schemeIn(text, "Pasted") ?? "null");

/** What each of these texts says. */
const SCHEME = {
    name: "Pasted",
    background: "#1e1e2e",
    foreground: "#cdd6f4",
    red: "#f38ba8",
    yellow: "#f9e2af",
    blue: "#89b4fa",
    brightBlue: "#74c7ec",
};

test("a scheme of Kitty has numbers for its colors, and its name in a comment", () => {
    const text = `## name: Mocha
background            #1e1e2e
foreground            #CDD6F4
selection_foreground  #1e1e2e
active_tab_background #cba6f7
color1  #f38ba8
color3  #f9e2af
color4  #89b4fa
color12 #74c7ec`;
    assert.deepEqual(schemeOf(text), { ...SCHEME, name: "Mocha" });
});

test("a scheme of Ghostty has them in a palette", () => {
    const text = `palette = 1=#f38ba8
palette = 3=#f9e2af
palette = 4=#89b4fa
palette = 12=#74c7ec
background = 1e1e2e
foreground = cdd6f4
selection-background = 585b70`;
    assert.deepEqual(schemeOf(text), { ...SCHEME, selectionBackground: "#585b70" });
});

test("a scheme of foot has the eight colors twice, and may have others for the light", () => {
    const text = `[colors-dark]
background=1e1e2e
foreground=cdd6f4
regular1=f38ba8
regular3=f9e2af
regular4=89b4fa
bright4=74c7ec
[colors-light]
background=eff1f5`;
    assert.deepEqual(schemeOf(text), SCHEME);
});

test("a scheme of Alacritty has them under heads, as it was written before and as it is now", () => {
    const now = `[colors.primary]
background = "#1e1e2e"
foreground = "#cdd6f4"
[colors.search.matches]
background = "#a6adc8"
[colors.selection]
background = "#585b70"
[colors.normal]
red = "#f38ba8"
yellow = "#f9e2af"
blue = "#89b4fa"
[colors.bright]
blue = "#74c7ec"`;
    const before = `colors:
  primary:
    background: '0x1e1e2e'
    foreground: '0xcdd6f4'
  selection:
    background: '0x585b70'
  normal:
    red: '0xf38ba8'
    yellow: '0xf9e2af'
    blue: '0x89b4fa'
  bright:
    blue: '0x74c7ec'`;
    assert.deepEqual(schemeOf(now), { ...SCHEME, selectionBackground: "#585b70" });
    assert.deepEqual(schemeOf(before), schemeOf(now));
});

test("a scheme of WezTerm has them in two lists", () => {
    const text = `[colors]
background = "#1e1e2e"
foreground = "#cdd6f4"
cursor_bg = "#f5e0dc"
ansi = [
    "#45475a", "#f38ba8", "#a6e3a1", "#f9e2af",
    "#89b4fa", "#f5c2e7", "#94e2d5", "#bac2de",
]
brights = ["#585b70", "#f38ba8", "#a6e3a1", "#f9e2af", "#74c7ec", "#f5c2e7", "#94e2d5", "#a6adc8"]
[metadata]
name = "Mocha"`;
    const { name, purple, brightWhite, cursorColor, brightBlue } = schemeOf(text);
    assert.deepEqual([name, purple, brightWhite], ["Mocha", "#f5c2e7", "#a6adc8"]);
    assert.deepEqual([cursorColor, brightBlue], ["#f5e0dc", "#74c7ec"]);
});

test("a scheme of iTerm has the parts of each color", () => {
    const parts = { Background: [30, 30, 46], Foreground: [205, 214, 244], "Ansi 1": [243, 139, 168] };
    const more = { "Ansi 3": [249, 226, 175], "Ansi 4": [137, 180, 250], "Ansi 12": [116, 199, 236] };
    const colors = Object.entries({ ...parts, ...more }).map(([key, rgb]) => {
        const says = ["Red", "Green", "Blue"].map((part, at) => {
            return `<key>${part} Component</key>\n<real>${rgb[at] / 255}</real>`;
        });
        return `<key>${key} Color</key>\n<dict>\n${says.join("\n")}\n</dict>`;
    });
    assert.deepEqual(schemeOf(`<plist version="1.0"><dict>${colors.join("\n")}</dict></plist>`), SCHEME);
});

test("other texts have none", () => {
    const texts = ["", "background: #1e1e2e; color: #cdd6f4", "red #f38ba8, blue #89b4fa", '{ "background": 1 }'];
    for (const text of texts) assert.equal(schemeIn(text, "Pasted"), undefined, text);
});
