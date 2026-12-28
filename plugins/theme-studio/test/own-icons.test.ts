// The tab "Files", "Your own": an SVG file as the icon of folders and of files.

import assert from "node:assert/strict";
import { test } from "node:test";
import { type Page, startGlint } from "glint/test";
import plugin from "../main.ts";
import { MOST_BYTES, MOST_IN_ALL } from "../making/agent/drawing.ts";
import { NAMES } from "../making/agent/names.ts";
import { plain, styleOf, type Theme, withStyle } from "../making/theme.ts";
import { FILES, FOLDERS } from "../pages/icons.ts";
import manifest from "../plugin.json" with { type: "json" };

/** An SVG with a circle as large as `r`, by which it is known again. */
const circle = (r: number): string =>
    `<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="${r}" fill="@accent"/></svg>`;

/** The page with `files` on the PC, by their names, of which the person picks the ones in `picks`. */
async function opened(files: Record<string, string>, { theme = plain(), picks = [] as string[] } = {}) {
    const there = Object.fromEntries(Object.entries(files).map(([name, file]) => [pathOf(name), file]));
    const look = { theme, isDark: false };
    const stored = { tab: "files" };
    const glint = await startGlint({ plugin, manifest, stored, look, files: there, picks: picks.map(pathOf) });
    const page = await glint.place("Theme Studio");
    await page.tab("Your own");
    return { glint, page, drawn: () => drawnOn(glint.look.theme) };
}

const pathOf = (name: string): string => `C:\\Icons\\${name}`;

/** The drawings of `theme`, by how large their circles are. */
const drawnOn = (theme: Theme): Record<string, number> =>
    Object.fromEntries(
        Object.entries<string>(styleOf(theme).drawings ?? {}).map(([name, svg]) => [
            name,
            Number(/ r=.(\d+)/.exec(svg)?.[1]),
        ]),
    );

const drop = (page: Page, ...names: string[]): Promise<void> => page.drop(...names.map(pathOf));

const nth = (icons: typeof FOLDERS, name: string): number => icons.findIndex((icon) => icon.name === name);

test("there is a tile for each icon of folders and files that a theme can have", () => {
    const those = NAMES.filter((name) => /^(folder|file)\b/.test(name));
    assert.deepEqual([...FOLDERS, ...FILES].map(({ name }) => name).sort(), [...those].sort());
});

test("an SVG file is the icon that is chosen, and can be taken away again", async () => {
    const files = { "a.svg": circle(1), "b.svg": circle(2), "c.svg": circle(3) };
    const { page, drawn } = await opened(files, { picks: ["a.svg", "b.svg"] });
    await page.press("Choose an SVG…");
    assert.deepEqual(drawn(), { folder: 1 });
    const music = nth(FOLDERS, "folder-music");
    await page.list("folder-icons").open(music);
    assert.deepEqual(drawn(), { folder: 1, "folder-music": 2 });
    assert.deepEqual(page.ticked, { "folder-icons": [music], "file-icons": [] });
    await page.list("file-icons").tick(nth(FILES, "file-code"));
    assert.deepEqual(page.list("folder-icons").ticked, []);
    await drop(page, "c.svg");
    assert.deepEqual(drawn(), { folder: 1, "folder-music": 2, "file-code": 3 });
    await page.press("Take it away");
    assert.deepEqual(drawn(), { folder: 1, "folder-music": 2 });
    await page.press("Undo");
    assert.deepEqual(drawn(), { folder: 1, "folder-music": 2, "file-code": 3 });
});

test("several files go by their names, in one step", async () => {
    const names = ["folder-music-dark.svg", "Folder-Music.svg", "file.svg", "attic.svg", "file-music.svg"];
    const files = Object.fromEntries(names.map((name, at) => [name, circle(at + 1)]));
    const { page, drawn } = await opened(files);
    await drop(page, ...names);
    assert.deepEqual(drawn(), { "folder-music-dark": 1, "folder-music": 2, file: 3 });
    assert.deepEqual(page.notices, ["Left out, as no icon is called so: attic.svg, file-music.svg"]);
    await page.press("Undo");
    assert.deepEqual(drawn(), {});
});

test("one for both sides takes the place of those for one, and other drawings stay", async () => {
    const drawings = { "folder-light": circle(1), "folder-dark": circle(2), "folder-home": circle(3), cat: circle(4) };
    const { page, drawn } = await opened({ "a.svg": circle(5) }, { theme: withStyle(plain(), { drawings }) });
    await drop(page, "a.svg");
    assert.deepEqual(drawn(), { cat: 4, folder: 5, "folder-home": 3 });
});

test("a file that is too large says so, and the look stays as it is", async () => {
    const { page, drawn } = await opened({ "large.svg": `${circle(1)}${" ".repeat(MOST_BYTES)}` });
    await assert.rejects(drop(page, "large.svg"), /large\.svg: Drawings of 64 KB at the most$/);
    assert.deepEqual(drawn(), {});
});

test("a look gets no more drawings than a theme's file has room for, but a smaller one in place of another", async () => {
    const heavy = (r: number) => circle(r).replace("</svg>", `<path d="${"M0 0".repeat(15_000)}"/></svg>`);
    const names = ["folder", ...Array.from({ length: 7 }, (_, at) => `drawing-${at}`)];
    const drawings = Object.fromEntries(names.map((name) => [name, heavy(1)]));
    assert.ok(Object.values(drawings).join("").length > MOST_IN_ALL);
    const { page, drawn } = await opened({ "a.svg": circle(2) }, { theme: withStyle(plain(), { drawings }) });
    await page.list("folder-icons").tick(1);
    await assert.rejects(drop(page, "a.svg"), /There is no room for more drawings$/);
    assert.equal(drawn()["folder-home"], undefined);
    await page.list("folder-icons").tick(0);
    await drop(page, "a.svg");
    assert.equal(drawn().folder, 2);
});

test("it is found by a word", async () => {
    const { page } = await opened({});
    await page.press("Find anything");
    await page.fill("What it is about", "svg");
    await page.press("Your own icons");
    assert.deepEqual(page.list("folder-icons").ticked, [0]);
});
