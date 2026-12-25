// "Your agent": what the person wishes for is made in front of them, step by step. They can stop it, take it back,
// answer it and go on with it, and an agent that they have connected themselves is seen at work here too.

import assert from "node:assert/strict";
import { test } from "node:test";
import { plugin } from "glint";
import { type Page, type StandIn, startGlint, type UsesTool } from "glint/test";
import { isSame, paletteOf, plain, styleOf } from "../making/theme.ts";
import { agent } from "../pages/agent.ts";
import type { Work } from "../pages/work.ts";
import { studio } from "../pages/studio.ts";
import manifest from "../plugin.json" with { type: "json" };

/** The studio with this page open, on a PC where `does` stands in for the person's Claude Code. */
async function opened(does?: StandIn["does"], more: Partial<Parameters<typeof startGlint>[0]> = {}) {
    const begun = Promise.withResolvers<Work>();
    const glint = await startGlint({
        plugin: plugin({
            places: {
                studio: (given) =>
                    studio(given, "start", (about) => {
                        begun.resolve(about.work);
                        return Promise.resolve({ title: "Your agent", side: agent(about) });
                    }),
            },
        }),
        manifest: { ...manifest, may: [...manifest.may, { agents: true, why: "To make a theme" }] },
        agents: does ? { claude: { name: "Claude Code", does } } : {},
        ...more,
        look: { theme: plain(), isDark: false },
    });
    const page = await glint.place("Theme Studio");
    const work = await begun.promise;
    return { glint, page, work, labels: () => work.history.moments.map(({ label }) => label) };
}

/** All words on the page, without what keeps them from being Markdown. */
const words = (page: Page): string => page.texts.join("\n").replaceAll("\\", "");

const wishes = async (page: Page, wish: string): Promise<void> => {
    await page.fill("What should it look like?", wish);
    await page.press("Make it");
};

const isOver = (page: Page) => page.buttons.includes("Something new") || page.buttons.includes("Make it");

const NIGHT = { changes: { dark: { window: "#0c1830" }, corners: "round" }, step: "Dark water", show: "dark" };
const LAMP = {
    name: "lamp",
    svg: "<svg viewBox='0 0 48 48'><circle cx='24' cy='24' r='9' fill='@green'/></svg>",
    step: "A green lamp",
};

/** An agent that makes a small theme. */
async function* makes(_: string, { call }: { call: UsesTool }) {
    yield { says: "A harbor, *then*." };
    await call("read_guide", { topic: "start" });
    await call("change_theme", NIGHT);
    await call("draw", LAMP);
    await call("finish", { name: "Pier Light", about: "One lamp over dark water." });
    return "Shall it rain?";
}

test("what the person wishes for is made step by step, and all of it is taken back with one press", async () => {
    const { glint, page, labels } = await opened(makes);
    assert.ok(!page.buttons.includes("Stop"));
    await page.press("Harbor at night");
    assert.match(page.fields["What should it look like?"], /harbor at night/);
    await page.press("Make it");
    await page.until(isOver);

    const [{ agent, wish, goesOn }] = glint.agents.asked;
    assert.deepEqual([agent, goesOn], ["claude", undefined]);
    assert.match(wish, /^A small harbor at night[\s\S]*no theme on yet[\s\S]*light side/);
    assert.deepEqual(labels(), ["As it was", "Dark water", "A green lamp"]);
    const { theme, isDark } = glint.look;
    assert.ok(isDark && paletteOf(theme, true).window === "#0c1830");
    const said = words(page);
    assert.match(said, /### Pier Light[\s\S]*Shall it rain\?[\s\S]*A harbor, \*then\*\.[\s\S]*“A small harbor/);
    assert.match(said, /> Reads how a theme is made\s*\n> Dark water\s*\n> A green lamp\s*\n> Gives it a name/);

    await page.press("Take it all back");
    assert.ok(isSame(glint.look.theme, plain()) && !glint.look.isDark);
    await page.press("Bring it back");
    assert.ok(isSame(glint.look.theme, theme));
    await page.press("Save…");
    assert.equal(page.openTab, "Save and share");
    assert.deepEqual(glint.log, []);
});

test("an agent that may take as long as it needs hears so, and the person reads first what that means", async () => {
    const { glint, page } = await opened(makes);
    const long = /half an hour, and uses more of your account/;
    assert.doesNotMatch(words(page), long);
    await page.fill("How long may it take?", "all");
    assert.match(words(page), long);
    await wishes(page, "A harbor");
    await page.until(isOver);
    assert.match(glint.agents.asked[0].wish, /as long as you need[^.]*"masterpiece"/);
    // What the person says next is about what there is, and no reason to begin all over.
    await page.fill("What should be different?", "Warmer");
    await page.press("Go on");
    await page.until(isOver);
    assert.doesNotMatch(glint.agents.asked[1].wish, /masterpiece/);
});

test("the pictures that the person shows go with the wish, and those that they have unticked don't", async () => {
    const names = ["bay.jpg", "wall.png", "hill.png", "lamp.jpg", "late.jpg"];
    const paths = names.map((name) => `C:\\Pictures\\${name}`);
    let said = "";
    let isBroken = true;
    const { glint, page } = await opened(
        async (_, { call }) => {
            said = JSON.stringify(await call("see_picture"));
            if (isBroken) throw new Error("It is asleep");
            await call("change_theme", NIGHT);
            return "As in your picture.";
        },
        {
            files: Object.fromEntries(paths.map((path) => [path, { width: 2400, height: 1600 }])),
            encodes: ({ as }) => (as === "jpeg" ? new Uint8Array([0xff, 0xd8, 0xff, 0xe0]) : "no JPEG"),
        },
    );
    assert.ok(!page.buttons.includes("Stop"));
    await page.drop(...paths);
    const shown = () => page.list("shown");
    assert.deepEqual(
        shown().tiles.map(({ title }) => title),
        names.slice(0, 4),
    );
    assert.deepEqual(shown().ticked, [0, 1, 2, 3]);
    assert.ok(!page.buttons.includes("Show it a picture…"));
    await shown().untick(1);
    await page.press("Make it");
    await page.until(isOver);
    assert.match(glint.agents.asked[0].wish, /^Make it look like what I show you\n[\s\S]*see_picture/);
    assert.match(said, /1\. “bay\.jpg”[\s\S]*2\. “hill\.png”[\s\S]*3\. “lamp\.jpg”/);
    assert.doesNotMatch(said, /wall|late/);
    // Nothing has come of it, so all of it is there to be asked for again.
    assert.match(words(page), /It is asleep/);
    assert.deepEqual(shown().ticked, [0, 1, 2]);
    isBroken = false;
    await page.press("Make it");
    await page.until(isOver);
    assert.match(words(page), /As in your picture\./);
    assert.ok(page.buttons.includes("Show it a picture…"));
});

test("it goes on in the same conversation, until the person begins with something new", async () => {
    const { glint, page } = await opened(async (_, { call, goesOn }) => {
        const [weather, step] = goesOn ? ["none", "No rain"] : ["rain", "Rain"];
        await call("change_theme", { changes: { weather }, step });
        return goesOn ? "It is dry now." : "It rains.";
    });
    await wishes(page, "Rain");
    await page.until(isOver);
    await page.fill("What should be different?", "Less rain");
    await page.press("Go on");
    await page.until(isOver);
    assert.equal(glint.agents.asked[1].goesOn, "conversation-1");
    assert.match(glint.agents.asked[1].wish, /^Less rain[\s\S]*goes on from the look as it is/);
    assert.equal(styleOf(glint.look.theme).weather, undefined);
    assert.match(words(page), /It is dry now\.[\s\S]*“Less rain”[\s\S]*It rains\.[\s\S]*“Rain”/);
    await page.press("Something new");
    await wishes(page, "Snow");
    assert.equal(glint.agents.asked[2].goesOn, undefined);
});

test("the same answer to another wish is there too", async () => {
    const { page } = await opened(async function* () {
        yield { says: "Done." };
        return "Done.";
    });
    await wishes(page, "Rain");
    await page.until(isOver);
    await page.fill("What should be different?", "More rain");
    await page.press("Go on");
    await page.until(isOver);
    assert.match(words(page), /“More rain”[\s\S]*Done\.[\s\S]*“Rain”/);
    assert.equal(words(page).split("Done.").length, 3, "each of them once");
});

test("Stop leaves what is made, and gives the words back where nothing is", async () => {
    let calls: UsesTool | undefined;
    const { glint, page, labels } = await opened(async (wish, { call }) => {
        calls = call;
        if (wish.startsWith("Night")) await call("change_theme", NIGHT);
        await new Promise(() => {});
    });
    await wishes(page, "Something");
    await page.press("Stop");
    await page.until(isOver);
    assert.equal(page.fields["What should it look like?"], "Something");
    await wishes(page, "Night");
    await page.until(() => labels().includes("Dark water"));
    await page.press("Stop");
    await page.until(isOver);
    const late = calls?.("change_theme", { changes: { corners: "square" }, step: "Late" });
    await assert.rejects(late ?? Promise.resolve());
    assert.equal(labels().at(-1), "Dark water");
    assert.equal(styleOf(glint.look.theme).corners, "round");
    // It knows nothing of the conversation that was stopped.
    await page.fill("What should be different?", "Go on, please");
    await page.press("Go on");
    assert.match(glint.agents.asked[2].wish, /^Go on, please[\s\S]*“Night”[\s\S]*was stopped/);
    assert.deepEqual(glint.log, []);
});

test("an agent that fails says why, and leaves the look as it was at its last step", async () => {
    const { glint, page } = await opened(async (_, { call }) => {
        await call("change_theme", NIGHT);
        throw new Error("Claude Code has reached its limit until 5 PM");
    });
    await wishes(page, "Night");
    await page.until(isOver);
    assert.ok(page.texts.includes("Claude Code has reached its limit until 5 PM"));
    assert.equal(page.fields["What should be different?"], "Night");
    assert.equal(paletteOf(glint.look.theme, true).window, "#0c1830");
    await page.press("Take it all back");
    assert.ok(isSame(glint.look.theme, plain()));
});

const LOOKS = [
    { name: "Dawn", changes: { corners: "square" } },
    { name: "Dusk", changes: { corners: "round" }, show: "dark" },
];

test("the person takes one of the looks that they are asked about, or says what else", async () => {
    const heard: string[] = [];
    const { glint, page, labels } = await opened(async (_, { call }) => {
        for (const question of ["Early or late?", "And now?"]) {
            heard.push((await call("let_them_choose", { question, looks: LOOKS })).text);
        }
    });
    await wishes(page, "A day");
    await page.until(() => page.tiles.length > 0);
    assert.match(words(page), /### Early or late\?/);
    await page.list("choices").tick(1);
    assert.equal(styleOf(glint.look.theme).corners, "round");
    assert.ok(glint.look.isDark);
    await page.until(() => words(page).includes("And now?"));
    await page.fill("Or say what you would rather have", "Noon");
    await page.press("Say it");
    await page.until(isOver);
    assert.match(heard[0], /They took “Dusk”/);
    assert.match(heard[1], /They took none of them.*“Noon”/);
    assert.deepEqual(labels(), ["As it was", "Dusk"]);
    assert.match(words(page), /“Noon”\s*“I take Dusk”\s*> Asks you: And now\?\s*“A day”\s*> Asks you: Early or late\?/);
});

test("a question can still be answered once the agent has ended", async () => {
    const { glint, page } = await opened(async (wish, { call }) => {
        const asks = { question: "Early or late?", looks: LOOKS };
        if (wish.startsWith("A day")) call("let_them_choose", asks).catch(() => {});
        await new Promise((goesOn) => setTimeout(goesOn));
        return "Tell me which.";
    });
    await wishes(page, "A day");
    await page.until(isOver);
    await page.list("choices").tick(1);
    assert.equal(styleOf(glint.look.theme).corners, "round");
    assert.ok(!page.tiles.length && glint.agents.asked.length === 1);
    await page.press("Go on");
    assert.match(glint.agents.asked[1].wish, /^I take Dusk\n/);
    assert.equal(glint.agents.asked[1].goesOn, "conversation-1");
    assert.deepEqual(glint.log, []);
});

test("what the person and an agent change at the same moment stays, and the tab that is open knows of it", async () => {
    const { glint, page } = await opened(makes);
    await page.press("Back");
    await page.tab("Colors");
    /** The handles on the wheel: the page would paint the window again with old ones. */
    const handles = () => page.blocks.flatMap(({ picture }) => picture?.handles?.map((one: any) => one.color) ?? []);
    assert.ok(!handles().includes("#ffaa00"));
    const changes = { dark: { accent: "#ffaa00", window: "#201008" } };
    await Promise.all([
        page.press("See it in the dark"),
        glint.agents.call("change_theme", { changes, step: "Amber" }, { agent: "Cursor" }),
    ]);
    assert.ok(glint.look.isDark);
    assert.equal(paletteOf(glint.look.theme, true).accent, "#ffaa00");
    assert.ok(handles().includes("#ffaa00"));
    await new Promise((goesOn) => setTimeout(goesOn, 400));
    assert.match(page.notices.join(), /^Cursor begins to change the look/);
    await page.press("Undo");
    assert.ok(isSame(glint.look.theme, plain()));
});

test("whenever the person presses something while an agent changes the look, both stays", async () => {
    const { glint, page } = await opened();
    for (let moments = 0; moments < 40; moments += 1) {
        const corners = moments % 2 ? "round" : "square";
        const isDark = !glint.look.isDark;
        const asks = glint.agents.call("change_theme", { changes: { corners }, step: "Corners" });
        for (let moment = 0; moment < moments; moment += 1) await Promise.resolve();
        await Promise.all([page.press(isDark ? "See it in the dark" : "See it in the light"), asks]);
        assert.deepEqual([styleOf(glint.look.theme).corners, glint.look.isDark], [corners, isDark], `${moments}`);
    }
});

test("who opens the studio again finds what was said, and goes on in the same conversation", async () => {
    const { glint, page } = await opened(makes);
    await wishes(page, "A harbor");
    await page.until(isOver);
    const { theme } = glint.look;
    await page.fill("What should be different?", "More fog");
    await page.close();

    const again = await glint.place("Theme Studio");
    assert.match(words(again), /### Pier Light[\s\S]*Shall it rain\?[\s\S]*> Dark water[\s\S]*“A harbor”/);
    await again.press("Take it all back");
    assert.ok(isSame(glint.look.theme, plain()));
    await again.press("Bring it back");
    assert.ok(isSame(glint.look.theme, theme));
    // What they were writing is there too.
    await again.press("Go on");
    await again.until(isOver);
    assert.equal(glint.agents.asked[1].goesOn, "conversation-1");
    assert.match(glint.agents.asked[1].wish, /^More fog\n/);
    await again.press("Something new");
    await again.close();
    assert.ok((await glint.place("Theme Studio")).buttons.includes("Make it"));
    assert.deepEqual(glint.log, []);
});

test("with another look on, the studio knows nothing more of what was said about the last one", async () => {
    const { glint, page } = await opened(makes);
    await wishes(page, "A harbor");
    await page.until(isOver);
    await page.close();
    await glint.wear({ ...plain(), name: "Moss", style: { corners: "square" } });
    const again = await glint.place("Theme Studio");
    assert.ok(again.buttons.includes("Make it") && !again.buttons.includes("Go on"));
});

test("an agent that was cut off goes on from there, and one that had done nothing is asked again", async () => {
    const { glint, page, labels } = await opened(async (wish, { call }) => {
        if (wish.startsWith("Night")) await call("change_theme", NIGHT);
        await new Promise(() => {});
    });
    await wishes(page, "Something");
    await page.close();
    const second = await glint.place("Theme Studio");
    assert.equal(second.fields["What should it look like?"], "Something");
    assert.doesNotMatch(words(second), /was stopped/);

    await wishes(second, "Night");
    await second.until(() => labels().length > 0 && paletteOf(glint.look.theme, true).window === "#0c1830");
    await second.close();
    const third = await glint.place("Theme Studio");
    assert.match(words(third), /Claude Code was stopped as the studio closed[\s\S]*> Dark water/);
    await third.fill("What should be different?", "Go on, please");
    await third.press("Go on");
    // It knows nothing of the conversation that was cut off.
    assert.equal(glint.agents.asked[2].goesOn, undefined);
    assert.match(glint.agents.asked[2].wish, /^Go on, please[\s\S]*“Night”[\s\S]*was stopped/);
    assert.doesNotMatch(words(third), /as the studio closed/);
    assert.deepEqual(glint.log, []);
});

test("an agent that the person has connected is seen at work, and does nothing more once it is stopped", async () => {
    const { glint, page } = await opened(makes);
    const asks = (tool: string, input: object) => glint.agents.call(tool, input, { agent: "Cursor" });
    await asks("change_theme", NIGHT);
    assert.match(words(page), /> Dark water/);
    await page.press("Stop");
    assert.match((await asks("draw", LAMP)).text, /The person has pressed Stop/);
    assert.equal(styleOf(glint.look.theme).stickers, undefined);
    await page.press("Let Cursor go on");
    await asks("draw", LAMP);
    await asks("finish", { name: "Pier Light", about: "One lamp." });
    assert.match(words(page), /### Pier Light[\s\S]*Say it to Cursor in its own window/);
    await page.press("Take it all back");
    assert.ok(isSame(glint.look.theme, plain()));
    await glint.agents.goes("Cursor");
    assert.deepEqual(glint.log, []);
});

test("who has closed the studio hears in a corner of the window that the agent is done", async () => {
    const { page } = await opened(makes);
    for (const isInSight of [true, false]) {
        page.isInSight = isInSight;
        await wishes(page, "Dark water");
        await page.until(isOver);
        await new Promise((goesOn) => setTimeout(goesOn, 400));
        assert.deepEqual(page.notices, isInSight ? [] : ["Claude Code is done"]);
        await page.press("Something new");
    }
});

test("without an agent there are the ways to one, and what a program needs is copied with one press", async () => {
    const { glint, page } = await opened();
    await page.press("Claude Code");
    assert.match(glint.opened[0], /^https:/);
    await page.press("Look again");
    assert.equal(page.notices.length, 1);
    await page.press("Connect another agent");
    await page.fill("The program with your agent", "cursor");
    await page.press("Copy it");
    assert.match(words(page), /\.cursor/);
    const { mcpServers } = JSON.parse(glint.copied[0]);
    assert.match(mcpServers["theme-studio"].command, /Glint\.exe$/);
    assert.ok(page.buttons.includes("Copied"));
    await glint.agents.comes("Cursor");
    assert.match(words(page), /Connected: Cursor/);
});
