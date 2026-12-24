// The hours follow the sun: each has a sky, a name and a theme that can be read, and a month has what one sees in it. The
// window has the hour that the sun is dragged to.

import assert from "node:assert/strict";
import { test } from "node:test";
import { pairs, ready } from "../making/check.ts";
import { colorsOf, contrast, distance } from "../making/color.ts";
import { type Moment, NAMES, nameOf, skyAt, themeAt } from "../making/hour.ts";
import { isSame, plain, type Theme, withStyle } from "../making/theme.ts";
import { begun } from "./begun.ts";
import { seenOf } from "./seen.ts";

const MONTHS = Array.from({ length: 12 }, (_, month) => month);
const SEEDS = Array.from({ length: 40 }, (_, seed) => seed);

/** The moments of a day, so many in an hour. */
const dayOf = (month: number, often: number): Moment[] =>
    Array.from({ length: 24 * often }, (_, at) => ({ hour: at / often, month }));

/** What can't be read in a theme or is missing from it, on the side that it is for. */
function faultsOf(theme: Theme): string[] {
    const seen = { light: seenOf(theme, false), dark: seenOf(theme, true) };
    const unread = pairs(theme.mode === "light" ? seen.light : seen.dark).filter(({ ratio, least }) => ratio < least);
    const lacking = ready(theme, seen).filter(({ isDone }) => !isDone);
    return [...unread, ...lacking].map(({ id }) => id).filter((id) => !["author", "about", "tags"].includes(id));
}

test("each half hour of the year gives a theme that can be read, for the side that the sky is", () => {
    for (const [seed, moment] of MONTHS.flatMap((month) => dayOf(month, 2)).entries()) {
        const theme = themeAt(moment, seed);
        assert.deepEqual(faultsOf(theme), [], JSON.stringify({ seed, moment, theme }));
        // The files lie on the sky itself, and with them what is written in the accent.
        const { window, accent } = seenOf(theme, theme.mode === "dark");
        const least = Math.min(...colorsOf(window).map((ground) => contrast(accent, ground)));
        assert.ok(least >= 4.5, JSON.stringify({ moment, window, accent }));
        assert.equal(theme.mode, skyAt(moment).isDark ? "dark" : "light");
        assert.deepEqual(themeAt(moment, seed), theme);
    }
});

test("it gets light once a day and dark once, summer has the longer days, and the sky never jumps", () => {
    const hours = MONTHS.map((month) => {
        const skies = dayOf(month, 10).map(skyAt);
        const turns = skies.filter(({ isDark }, at) => isDark !== skies.at(at - 1)?.isDark);
        assert.equal(turns.length, 2, `month ${month}`);
        for (const [at, sky] of skies.entries()) {
            const before = skies.at(at - 1) ?? sky;
            assert.ok(distance(before.from, sky.from) < 0.09 && distance(before.to, sky.to) < 0.09, `${month} ${at}`);
        }
        return skies.filter(({ isDark }) => !isDark).length / 10;
    });
    assert.ok(hours[5] > 15 && hours[5] < 16.5, `June has ${hours[5]} hours`);
    assert.ok(hours[11] > 8 && hours[11] < 9.5, `December has ${hours[11]} hours`);
    assert.equal(Math.max(...hours), hours[5]);
});

test("each name is one of the list, and each of the list is the name of a moment", () => {
    const names = new Set(MONTHS.flatMap((month) => dayOf(month, 4)).map(nameOf));
    assert.deepEqual([...names].sort(), [...NAMES].sort());
    assert.equal(nameOf({ hour: 23.5, month: 0 }), "Winter night");
    assert.equal(nameOf({ hour: 17, month: 7 }), "Late summer afternoon");
});

test("a month has its own weather, and a seed looks at the same place the whole day", () => {
    const seenAt = (moment: Moment, key: string) => [
        ...new Set(SEEDS.map((seed) => themeAt(moment, seed).style?.[key])),
    ];
    assert.deepEqual(seenAt({ hour: 13, month: 3 }, "scene").sort(), ["blossom", "meadow"]);
    assert.deepEqual(seenAt({ hour: 13, month: 3 }, "weather"), ["petals"]);
    assert.deepEqual(seenAt({ hour: 13, month: 0 }, "weather"), ["snow"]);
    assert.deepEqual(seenAt({ hour: 23.5, month: 5 }, "weather"), ["fireflies"]);
    assert.deepEqual(seenAt({ hour: 23.5, month: 7 }, "weather"), ["stars"]);
    for (const month of MONTHS) {
        const placesAt = (hour: number) => SEEDS.map((seed) => themeAt({ hour, month }, seed).style?.scene);
        assert.deepEqual(placesAt(10), placesAt(15));
        assert.ok(month === 3 || new Set(placesAt(13)).size > 1, `month ${month}`);
    }
});

test("the window has the hour that the sun is dragged to, and all of it is one step", async () => {
    const { glint, page } = await begun({ theme: withStyle(plain(), { corners: "round" }) });
    await page.press("An hour of the day");
    await page.fill("month", 7);
    const before = glint.look.theme;
    const [said] = page.texts;
    for (const across of [0.3, 0.7, 13 / 24]) await page.move(0, across, 0.5);
    assert.equal(glint.look.isDark, false);
    assert.equal(glint.look.theme.name, nameOf({ hour: 13, month: 6 }));
    assert.match(page.texts[0], /1:00/);
    await page.move(0, 1 / 48, 0.5);
    assert.equal(glint.look.isDark, true);
    await page.press("Undo");
    assert.ok(isSame(glint.look.theme, before));
    assert.deepEqual(page.texts, [said]);
});

test("another place and an hour that is offered are steps of their own", async () => {
    const { glint, page } = await begun();
    await page.press("An hour of the day");
    // At night it can be this hour's look already, and its tile is ticked.
    await page.move(0, 13 / 24, 0.5);
    const { theme } = glint.look;
    await page.press("Another place");
    const elsewhere = glint.look.theme;
    const [said] = page.texts;
    await page.list("best").tick(5);
    assert.match(page.texts[0], /11:30/);
    await page.press("Undo");
    assert.ok(isSame(glint.look.theme, elsewhere));
    assert.deepEqual(page.texts, [said]);
    await page.press("Undo");
    assert.ok(isSame(glint.look.theme, theme));
});
