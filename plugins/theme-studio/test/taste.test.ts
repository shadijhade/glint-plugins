// What somebody likes is found out by what they take, and the looks that are made for them are more to it than chance is.

import assert from "node:assert/strict";
import { test } from "node:test";
import { dice } from "../making/chance.ts";
import { children } from "../making/garden.ts";
import { themeAt } from "../making/hour.ts";
import { answered, bestOf, liking, type Taste, type Traits, traitsOf, twoOf, UNKNOWN } from "../making/taste.ts";
import { isSame, plain, withColors } from "../making/theme.ts";
import { begun } from "./begun.ts";
import { seenOf } from "./seen.ts";

/** What some looks are like that differ as much as those that Glint thinks up. */
function traitsOfMany(): Traits[] {
    const themes = Array.from({ length: 30 }, (_, seed) => {
        const throws = dice(seed);
        const sky = themeAt({ hour: throws.between(0, 24), month: throws.whole(0, 11) }, seed);
        return [sky, ...children([sky], { count: 5, seed, wild: 100, locked: [], seen: seenOf })];
    });
    return themes.flat().map((theme) => {
        const isDark = theme.mode === "dark";
        return traitsOf(theme, isDark, seenOf(theme, isDark));
    });
}

test("after eight answers the looks for somebody are more to their taste than most", () => {
    const all = traitsOfMany();
    const ranks = Array.from({ length: 40 }, (_, person) => {
        const throws = dice(`person ${person}`);
        const wants = throws.mixed(Object.keys(all[0])).slice(0, 5);
        const own: Taste = {
            ...UNKNOWN,
            likes: Object.fromEntries(wants.map((trait, at) => [trait, at % 2 ? -1 : 1])),
        };
        let taste = UNKNOWN;
        for (let round = 0; round < 8; round += 1) {
            const some = throws.mixed(all).slice(0, 24);
            const [one, other] = twoOf(taste, some).map((at) => some[at]);
            taste = liking(own, one) > liking(own, other) ? answered(taste, one, other) : answered(taste, other, one);
        }
        const likings = all.map((traits) => liking(own, traits));
        const best = bestOf(taste, all, 6).map((at) => likings[at]);
        assert.equal(best.length, 6);
        return best.reduce((sum, one) => sum + likings.filter((other) => other <= one).length / all.length / 6, 0);
    });
    const middle = ranks.reduce((sum, rank) => sum + rank, 0) / ranks.length;
    assert.ok(middle > 0.72, `better than ${middle}`);
});

const RED = { ...withColors(plain(), false, { accent: "#c81e1e" }), name: "Red" };

test("the window has the look that is taken, and in the end one that is made for the taste", async () => {
    const { glint, page } = await begun({ theme: RED });
    await page.press("This or that?");
    const [one, other] = page.list("two").tiles.map(({ title }) => title);
    await page.list("two").tick(1);
    assert.equal(glint.look.theme.name, other);
    assert.ok(!page.list("two").tiles.some(({ title }) => title === one || title === other));
    for (let round = 1; round < 7; round += 1) await page.list("two").tick(0);
    await page.press("Neither of them");
    assert.equal(page.list("best").tiles.length, 6);
    assert.deepEqual(page.list("best").ticked, [0]);
    assert.equal(glint.look.theme.name, page.list("best").tiles[0].title);
    await page.press("Back");
    // Seven were taken. The best can be the last of them, which is on already and no step of its own.
    for (let step = 0; step < 8 && !isSame(glint.look.theme, RED); step += 1) await page.press("Undo");
    assert.ok(isSame(glint.look.theme, RED));
});

test("the taste is known the next time, until it is to be forgotten", async () => {
    const { glint, page } = await begun({ theme: RED });
    await page.press("This or that?");
    for (let round = 0; round < 3; round += 1) await page.list("two").tick(0);
    await page.press("That's enough");
    await page.close();
    const { theme } = glint.look;
    const again = await glint.place("Theme Studio");
    await again.press("This or that?");
    assert.equal(again.list("best").tiles.length, 6);
    assert.ok(isSame(glint.look.theme, theme));
    await again.press("Forget my taste");
    assert.equal(again.list("two").tiles.length, 2);
    assert.equal(glint.stored.get("taste"), undefined);
});
