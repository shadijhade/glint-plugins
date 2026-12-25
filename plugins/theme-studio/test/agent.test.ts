// What the person's own agent makes with its tools is what the tools say: Glint takes it, it can be read, each step can
// be taken back, and what the person does meanwhile stays. No agent and no Glint is here, but what stands in for them.

import assert from "node:assert/strict";
import { test } from "node:test";
import { type Answer, type Desk, type Look, type Reply, type Shown, toolsFor, wishOf } from "../making/agent.ts";
import { deedOf } from "../making/agent/deeds.ts";
import { checked } from "../making/agent/drawing.ts";
import { GUIDE } from "../making/agent/guide.ts";
import { RAILWAY } from "../making/agent/guide/railway.ts";
import { STATION } from "../making/agent/guide/station.ts";
import type { Pixels } from "../making/agent/desk.ts";
import { PROGRAMS } from "../making/agent/programs.ts";
import { BESIDE, COLORS } from "../making/agent/values.ts";
import { shownIn, unsaidIn } from "../making/agent/window/index.ts";
import { RAIL } from "../making/agent/window/layout.ts";
import { MAKERS } from "../making/drawn/index.ts";
import { added, begun, type History, hereIn, withHere, wentTo } from "../making/history.ts";
import { OPTIONS } from "../making/options.ts";
import type { Room } from "../making/poster/look.ts";
import { isSame, paletteOf, plain, styleOf, type Theme, withColors, withStyle } from "../making/theme.ts";
import { seenOf } from "./seen.ts";

const sidesOf = (theme: Theme) => ({ light: seenOf(theme, false), dark: seenOf(theme, true) });

/** The look that is made, as the studio's `Work` has it. */
class Hands {
    theme: Theme = plain();
    isDark = false;
    sides = sidesOf(plain());
    history: History = begun({ theme: plain(), isDark: false, label: "As it was", at: 0 });

    catchUp = () => Promise.resolve();

    change(label: string, make: (theme: Theme) => Theme, { isDark = this.isDark } = {}): Promise<void> {
        this.#wear(make(this.theme), isDark);
        const here = hereIn(this.history);
        if (!isSame(here.theme, this.theme) || here.isDark !== isDark) {
            this.history = added(this.history, { theme: this.theme, isDark, label, at: 0 });
        }
        return Promise.resolve();
    }

    turn(isDark: boolean): Promise<void> {
        this.#wear(this.theme, isDark);
        this.history = withHere(this.history, { isDark });
        return Promise.resolve();
    }

    call(words: Partial<Theme>): void {
        this.theme = { ...this.theme, ...words };
        this.history = withHere(this.history, { theme: this.theme });
    }

    goTo(id: number): Promise<void> {
        this.history = wentTo(this.history, id);
        const { theme, isDark } = hereIn(this.history);
        this.#wear(theme, isDark);
        return Promise.resolve();
    }

    #wear(theme: Theme, isDark: boolean): void {
        [this.theme, this.isDark, this.sides] = [theme, isDark, sidesOf(theme)];
    }
}

/** A picture of a window that is black all over, but for this room, which is white. */
function black(white: Room = { x: 0, y: 0, wide: 0, high: 0 }): Pixels {
    const [width, height] = [1040, 660];
    const data = new Uint8Array(width * height * 4);
    for (let y = white.y; y < white.y + white.high; y += 1) {
        data.fill(255, (y * width + white.x) * 4, (y * width + white.x + white.wide) * 4);
    }
    return { data, width, height };
}

/** An agent's tools, the look that they change, and what the person is asked. */
function begins(
    ideas: readonly Theme[] = [],
    png: Desk["png"] = () => Promise.resolve(new Uint8Array([1])),
    pixels: Desk["pixels"] = () => Promise.resolve(black()),
) {
    const work = new Hands();
    const pictures: Shown[] = [];
    const asked: { question: string; looks: readonly Look[]; answer(reply: Reply): void }[] = [];
    let isDone = false;
    const desk: Desk = {
        work,
        pictures: () => pictures,
        sidesOf: (theme) => Promise.resolve(sidesOf(theme)),
        read: (text) => Promise.resolve(JSON.parse(text)),
        ideas: () => Promise.resolve([...ideas]),
        png,
        pixels,
        asks(question, looks) {
            const { promise, resolve } = Promise.withResolvers<Reply>();
            asked.push({ question, looks, answer: resolve });
            return promise;
        },
        done: () => void (isDone = true),
        say: (text) => text,
    };
    const tools = new Map(toolsFor(desk).map((tool) => [tool.name, tool]));
    const uses = (name: string, input: object = {}, signal = new AbortController().signal): Promise<Answer> =>
        tools.get(name)?.does(input, { signal }) ?? Promise.reject(new Error(`There is no tool "${name}"`));
    return {
        work,
        pictures,
        asked,
        uses,
        isDone: () => isDone,
        says: async (name: string, input?: object) => (await uses(name, input)).text,
        labels: () => work.history.moments.map(({ label }) => label),
    };
}

const MOON = "<svg viewBox='0 0 48 48'><circle cx='24' cy='24' r='20' fill='@accent'/></svg>";

test("the guide's examples are made just as they stand there, and everything in them can be read", async () => {
    for (const steps of [RAILWAY, STATION]) {
        const { says, work, labels, isDone } = begins();
        for (const { tool, input } of steps) {
            const text = await says(tool, input);
            assert.doesNotMatch(text, /refuses|isn't|otherwise|Hard to read|no room/, `${tool}: ${text}`);
        }
        assert.ok(isDone() && work.theme.name && work.theme.about);
        const { drawings } = styleOf(work.theme);
        for (const name of ["scene", "head", "folder"]) assert.ok(drawings[name], name);
        for (const isDark of [false, true]) assert.ok(paletteOf(work.theme, isDark).window);
        assert.equal(labels().length, steps.filter(({ input }) => "step" in input).length + 1);
        assert.match(await says("check_theme"), /can be seen well, in the light and in the dark/);
    }
});

test("a topic of the guide can be read at once, and each drawing in it is one that Glint takes", () => {
    for (const [name, { text }] of Object.entries(GUIDE)) {
        assert.ok(text().length < 12_000, `${name} has ${text().length} letters`);
        const drawings = text().match(/<svg viewBox[\s\S]*?<\/svg>/g) ?? [];
        for (const svg of drawings) assert.deepEqual(checked(svg).wrong, [], `${name}: ${svg}`);
    }
    const [options, colors] = [GUIDE.options.text(), GUIDE.colors.text()];
    for (const key of [...Object.keys(OPTIONS), ...Object.keys(BESIDE)]) {
        assert.match(options, new RegExp(`\\b${key}\\b.*: `), key);
    }
    for (const color of COLORS) assert.match(colors, new RegExp(`\\b${color}\\b`), color);
});

test("what Glint doesn't know is refused with what is nearest to it, and all else is done", async () => {
    const { says, work, labels } = begins();
    const text = await says("change_theme", {
        changes: {
            corners: "rounded",
            colour: "#102030",
            glowStrength: 140,
            window: "#102030",
            dark: { window: "rgb(16, 32, 48)", acent: "#ffaa00", sheet: "midnight" },
            stickers: [{ draw: "own:moon" }],
        },
        step: "Deep water",
    });
    assert.deepEqual(paletteOf(work.theme, true), { window: "#102030" });
    assert.equal(styleOf(work.theme).glowStrength, 100);
    assert.equal(styleOf(work.theme).stickers, undefined);
    assert.match(text, /corners: "rounded" isn't one of .*The nearest is "round"/);
    assert.match(text, /window: a color belongs to a side/);
    assert.match(text, /dark\.acent: .*The nearest is "accent"/);
    assert.match(text, /dark\.sheet: "midnight" is no color/);
    assert.match(text, /there is no drawing "moon" yet/);
    assert.deepEqual(labels(), ["As it was", "Deep water"]);
    assert.match(await says("change_theme", { changes: { corners: "spiky" }, step: "Spikes" }), /^Nothing is changed/);
    assert.equal(labels().length, 2);
});

test("a drawing is seen where its name says, and one that Glint can't draw changes nothing", async () => {
    const { uses, says, work } = begins();
    const { text, pictures } = await uses("draw", { name: "scene", svg: MOON, step: "A moon" });
    assert.match(text, /“scene” is in the theme and seen/);
    assert.match(text, /best with viewBox '0 0 1600 1000'/);
    assert.equal(pictures?.length, 2);
    assert.equal(styleOf(work.theme).scene, "own");
    await says("draw", { name: "moon", svg: MOON, step: "It rises", place: { at: "top-end", size: 90 } });
    await says("draw", { name: "lamp", svg: MOON, step: "A lamp", for: "emblem" });
    const { stickers, emblem, drawings } = styleOf(work.theme);
    assert.deepEqual(stickers, [{ at: "top-end", size: 90, draw: "own:moon" }]);
    assert.equal(emblem, "own:lamp");
    assert.deepEqual(Object.keys(drawings), ["scene", "moon", "lamp"]);
    const before = work.theme;
    const letters = MOON.replace("<circle", "<text>Hi</text><circle").replace("@accent", "@acent");
    const wrong = await says("draw", { name: "folder-musik", svg: letters, step: "Letters" });
    assert.match(wrong, /there can be no text in it/);
    assert.match(wrong, /the nearest is "@accent"/);
    assert.match(wrong, /the nearest is "folder-music"/);
    assert.equal(work.theme, before);
    assert.equal(await says("get_drawing", { name: "moon" }), MOON);
});

test("a sticker moves as it says, and is seen only where there is room for it", async () => {
    const { says, work } = begins();
    const place = { moves: "float", mirrors: "no", room: 4000 };
    const wrong = await says("draw", { name: "moon", svg: MOON, step: "It rises", place });
    assert.match(wrong, /moves: it is one of still, floats.*The nearest is "floats"/);
    assert.match(wrong, /mirrors: it is true or false/);
    await says("draw", { name: "moon", svg: MOON, step: "A moon", for: "later" });
    const stuck = (room: number) => [{ draw: "own:moon", on: "window", moves: "glows", mirrors: false, room }];
    const seen = () => shownIn(work.theme, false, work.sides.light, "window").svg.includes("on-window");
    assert.doesNotMatch(await says("change_theme", { changes: { stickers: stuck(4000) }, step: "Far" }), /refuses/);
    assert.deepEqual(styleOf(work.theme).stickers, stuck(4000));
    assert.equal(seen(), false);
    await says("change_theme", { changes: { stickers: stuck(300) }, step: "Near" });
    assert.equal(seen(), true);
});

test("what is stuck on a header turns paler under its two lines alone, and what goes by stays as it is", async () => {
    const { says, work } = begins();
    await says("draw", { name: "moon", svg: MOON, step: "A moon", for: "later" });
    const veils = async (moves: string) => {
        const stickers = [{ draw: "own:moon", on: "head", at: "top-start", x: 0, y: 0, size: 100, moves }];
        await says("change_theme", { changes: { head: "huge", stickers }, step: "There" });
        const { svg, words } = unsaidIn(work.theme, true, work.sides.dark);
        const rooms = [...svg.matchAll(/<filter id="line-\d-veil".*?<\/filter>/g)].map(([veil]) => {
            const [y, high] = [...(/<feFlood x="\S+" y="(\S+)" width="\S+" height="(\S+)"/.exec(veil) ?? [])]
                .slice(1)
                .map(Number);
            return { y, high };
        });
        return { rooms, words: words.filter(({ part }) => part === "the header").map(({ room }) => room) };
    };
    const { rooms, words } = await veils("drifts");
    assert.equal(rooms.length, 2);
    // Each of them is over the letters of its line, and no higher than it takes to end softly.
    for (const [nth, { y, high }] of rooms.entries()) {
        assert.ok(y <= words[nth].y + 6 && y + high >= words[nth].y + words[nth].high - 6);
        assert.ok(high <= words[nth].high + 24);
    }
    assert.deepEqual((await veils("passes")).rooms, []);
});

test("the sidebar's rows end over a sticker that nothing is to lie over, or begin under it", async () => {
    const { says, work } = begins();
    await says("draw", { name: "moon", svg: MOON, step: "A moon", for: "later" });
    /** Where the first and the last words of the sidebar are, with a moon there that is so high. */
    const rows = async (at: string, size: number, keepsClear: boolean) => {
        const stickers = [{ draw: "own:moon", on: "sidebar", at, x: 0, y: 0, size, keepsClear }];
        const said = await says("change_theme", { changes: { stickers }, step: "There" });
        assert.doesNotMatch(said, /refuses/);
        const { svg, words } = unsaidIn(work.theme, false, work.sides.light);
        const inside = words.filter(({ part }) => part === "the sidebar").map(({ room }) => room);
        const [first, last] = [inside[0].y, Math.max(...inside.map(({ y, high }) => y + high))];
        return { first, last, isThere: svg.includes("on-sidebar") };
    };
    const [usual, foot, top] = [
        await rows("bottom", 200, false),
        await rows("bottom", 200, true),
        await rows("top-start", 100, true),
    ];
    assert.ok(usual.last > 460 && foot.last <= 460 && usual.isThere && foot.isThere);
    assert.equal(foot.first, usual.first);
    assert.equal(top.first, usual.first + 100);
    // Where it would need more than a third of the sidebar, it isn't there, and the rows are where they always are.
    assert.deepEqual(await rows("bottom", 300, true), { ...usual, isThere: false });
    const wrong = { stickers: [{ draw: "own:moon", on: "sidebar", keepsClear: "yes" }] };
    assert.match(await says("change_theme", { changes: wrong, step: "No" }), /keepsClear: it is true or false/);
});

test("Settings are at the foot of the sidebar, over what keeps its place clear, and only where there is room", async () => {
    const { says, work } = begins();
    await says("draw", { name: "moon", svg: MOON, step: "A moon", for: "later" });
    /** Where Settings are, with a moon at the foot that is so high. */
    const settings = async (size: number, tabs = "top") => {
        const stickers = [{ draw: "own:moon", on: "sidebar", at: "bottom", x: 0, y: 0, size, keepsClear: true }];
        await says("change_theme", { changes: { stickers, tabs }, step: "There" });
        const { words } = unsaidIn(work.theme, false, work.sides.light);
        return words.find(({ text }) => text === "Settings")?.room;
    };
    const [low, high] = [await settings(20), await settings(60)];
    assert.ok(low && high);
    assert.equal(low.y - high.y, 40);
    // Tabs take up the room that it would need over so large a moon.
    assert.equal(await settings(200, "sidebar"), undefined);
});

test("the check tells of words that are lost in what is drawn behind them, and where that is", async () => {
    let white: Room | undefined;
    const { says, work } = begins([], undefined, () => Promise.resolve(black(white)));
    const head = "<svg viewBox='0 0 2000 100'><circle cx='900' cy='70' r='30' fill='@accent'/></svg>";
    const dark = { window: "#101820", sheet: "#101820", text: "#f4f4f4" };
    await says("change_theme", { changes: { dark, head: "large" }, step: "Night" });
    await says("draw", { name: "head", svg: head, step: "A header" });
    assert.doesNotMatch(await says("check_theme"), /drawn behind it/);
    const { words, svg } = unsaidIn(work.theme, true, work.sides.dark);
    const name = words.find(({ text, part }) => text === "Studio" && part === "the header");
    assert.ok(name && !svg.includes("Studio"));
    const [x, y, high] = [name.room.x, name.room.y, name.room.high].map(Math.round);
    white = { x: x + 40, y: y - 2, wide: 30, high: high + 4 };
    const said = await says("check_theme");
    assert.match(said, /dark, the header: “Studio”: 1\.\d, and needs 3, at x \d+ to \d+ of the drawing “head”/);
    assert.doesNotMatch(said, /can be seen well/);
});

test("what the person does meanwhile is told, and only the agent's own steps are taken back", async () => {
    const { says, work, labels } = begins();
    await says("change_theme", { changes: { corners: "round" }, step: "Round" });
    await work.change("My folders", (theme) => withColors(theme, false, { folder: "#aa3355" }));
    assert.match(await says("get_theme"), /The person has changed the look themselves meanwhile: “My folders”/);
    assert.match(await says("undo"), /Nothing is taken back/);
    await says("change_theme", { changes: { lines: "bold" }, step: "Lines" });
    await says("change_theme", { changes: { depth: "hard" }, step: "Shadows" });
    assert.match(await says("undo", { steps: 5 }), /“Shadows”, “Lines”\. The step before those isn't yours/);
    assert.equal(hereIn(work.history).label, "My folders");
    assert.equal(paletteOf(work.theme, false).folder, "#aa3355");
    assert.equal(styleOf(work.theme).corners, "round");
    assert.equal(labels().length, 5);
    await work.goTo(work.history.moments[0].id);
    assert.match(await says("see_theme"), /The person has gone back to “As it was” meanwhile/);
});

test("the person chooses between looks, in time or later, and the agent hears of it", async () => {
    const { uses, says, work, asked } = begins();
    const looks = [
        { name: "Dawn", changes: { light: { window: "#ffd9c0" } } },
        { name: "Dusk", changes: { dark: { window: "#201830" } }, show: "dark" },
    ];
    const answer = uses("let_them_choose", { question: "Early or late?", looks });
    await new Promise((goesOn) => setTimeout(goesOn));
    assert.deepEqual(
        asked[0].looks.map(({ name, theme, isDark }) => [name, paletteOf(theme, isDark ?? false).window]),
        [
            ["Dawn", "#ffd9c0"],
            ["Dusk", "#201830"],
        ],
    );
    asked[0].answer({ words: "Later, and with rain" });
    assert.match((await answer).text, /They took none of them.*“Later, and with rain”/);

    const stops = new AbortController();
    const late = uses("let_them_choose", { question: "And now?", looks }, stops.signal);
    await new Promise((goesOn) => setTimeout(goesOn));
    stops.abort();
    assert.match((await late).text, /hasn't answered yet/);
    asked[1].answer({ look: "Dusk" });
    assert.match(await says("get_theme"), /The person has answered “And now\?”\. They took “Dusk”/);

    const wrong = [{ name: "Noon", changes: { corners: "spiky" } }, looks[0]];
    assert.match(await says("let_them_choose", { question: "Or?", looks: wrong }), /hasn't seen them yet[\s\S]*“Noon”/);
    assert.equal(asked.length, 2);
    assert.ok(isSame(work.theme, plain()));
});

test("the studio's own makers give a look, a drawing of each kind, an effect and the other side", async () => {
    const moss = withColors(plain("Moss"), true, { window: "#10201a", accent: "#7fd08a" });
    const { says, work } = begins([moss]);
    assert.match(await says("begin_with", { words: "moss" }), /1 “Moss”[\s\S]*Nothing is changed yet/);
    assert.ok(isSame(work.theme, plain()));
    await says("begin_with", { take: 1, step: "Moss to begin with" });
    assert.equal(paletteOf(work.theme, true).window, "#10201a");
    for (const { id, uses } of MAKERS) {
        const text = await says("make_drawing", { maker: id, what: uses[0], seed: 7, step: id });
        assert.match(text, new RegExp(`The ${uses[0]} is drawn, with seed 7`), id);
    }
    await says("make_other_side", { from: "dark", step: "By day", show: true });
    assert.equal(work.isDark, false);
    assert.ok(paletteOf(work.theme, false).window);
    assert.match(await says("add_effect", { effect: "sepia", step: "Old paper" }), /^The effect is on/);
});

test("what can't be read is mended only if the agent wants that", async () => {
    const { says, work, labels } = begins();
    await says("change_theme", { changes: { light: { folder: "#fdfdfd", red: "#ffdddd" } }, step: "Pale" });
    assert.match(await says("check_theme"), /Hard to read:/);
    assert.equal(labels().length, 2);
    assert.match(await says("check_theme", { mend: true }), /^Mended: /);
    assert.notEqual(paletteOf(work.theme, false).folder, "#fdfdfd");
    assert.deepEqual(labels(), ["As it was", "Pale", "Readable"]);
});

test("a theme has its name once it is finished, and nobody else's", async () => {
    const { says, work, isDone } = begins();
    await work.change("Theirs", () => ({ ...withStyle(plain("Harbor"), { corners: "round" }), author: "Somebody" }));
    assert.match(await says("finish", { name: "x".repeat(50), about: "At www.example.com" }), /more than 40 letters/);
    assert.ok(!isDone() && work.theme.name === "Harbor");
    const text = await says("finish", { name: " Low Tide ", about: "Wet sand and a gray sky.", tags: ["Calm"] });
    assert.match(text, /It began as “Harbor” by Somebody/);
    const { name, author, about, tags } = work.theme;
    assert.deepEqual([name, author, about, tags], ["Low Tide", undefined, "Wet sand and a gray sky.", ["calm"]]);
    assert.ok(isDone());
});

test("what is behind glass is drawn once more for all parts that are made of it", () => {
    const water = withStyle(plain("Water"), { sheet: "islands", tabs: "folder", address: "pill" });
    const panesOf = (glass: string) => {
        const { svg } = shownIn(withStyle(water, { glass }), true, seenOf(water, true), "window");
        const [, ways = ""] = svg.match(/<clipPath id="panes"><path d="([^"]*)"/) ?? [];
        return [ways.split("M").length - 1, svg.split('href="#behind"').length - 1];
    };
    // The toolbar, then the address and the sidebar, then the files, and their tab, which can't be a part of glass.
    const seen = ["none", "floats", "panels", "all"].map(panesOf);
    assert.deepEqual(seen, [
        [0, 0],
        [1, 2],
        [3, 2],
        [5, 2],
    ]);
});

test("under tabs in the title bar is the address, and a toolbar at the top that doesn't float is with it", () => {
    const startsOf = (style: object) => {
        const theme = withStyle(plain(), { tabs: "title", bar: "top", barAlign: "start", ...style });
        const { words } = unsaidIn(theme, false, seenOf(theme, false));
        const names = ["the tabs", "the address", "New folder", "the sidebar"];
        return names.map((name) => words.find(({ text, part }) => name === text || name === part)!.room);
    };
    const [tabs, address, tools, places] = startsOf({ barShape: "strip" });
    assert.ok(tabs.y < address.y && address.y < tools.y && tools.y < places.y && tools.x < RAIL);
    // It isn't in a window whose files are on glass either.
    for (const style of [{ barShape: "floating" }, { barShape: "strip", glass: "all" }]) {
        const [tabs, address, tools, places] = startsOf(style);
        assert.ok(tabs.y < address.y && address.y < places.y && tools.x > RAIL, JSON.stringify(style));
    }
});

test("a picture that Glint can't make is no reason to lose the step", async () => {
    const { says, work } = begins([], () => Promise.reject(new Error("no")));
    const text = await says("draw", { name: "head", svg: MOON, step: "A moon" });
    assert.match(text, /“head” is in the theme and seen[\s\S]*There is no picture this time/);
    assert.equal(styleOf(work.theme).headCover, "scene");
});

test("an agent sees what the person shows it, and what most of that is made of", async () => {
    const { pictures, says, uses } = begins();
    assert.match(await says("see_picture"), /shows you no picture/);
    const [bay, wall] = [new Uint8Array([1]), new Uint8Array([2])];
    pictures.push(
        { name: "bay.jpg", data: bay, colors: [{ color: "#264653", share: 0.634 }] },
        { name: "wall.png", data: wall, colors: [] },
    );
    const answer = await uses("see_picture");
    assert.match(answer.text, /1\. “bay\.jpg”, most of it in #264653 \(63 %\)\n2\. “wall\.png”$/);
    assert.deepEqual(answer.pictures, [bay, wall]);
});

test("each tool has words of its own for the person who watches", () => {
    const { uses: _, ...studio } = begins();
    const names = toolsFor({ work: studio.work } as unknown as Desk).map(({ name }) => name);
    const deeds = names.map((name) => deedOf(name, {}, "light"));
    assert.equal(new Set(deeds).size, names.length);
    assert.ok(!deeds.includes(deedOf("no_such_tool", {}, "light")));
});

test("an agent hears what is on, and what was asked for before it was stopped", () => {
    const around = { language: "pt-BR", isDark: true, goesOn: false, hasLook: true, name: "Harbor" };
    const wish = wishOf("  Warmer  ", { ...around, before: ["A quiet port"] });
    assert.match(wish, /^Warmer\n/);
    assert.match(wish, /“A quiet port”[\s\S]*“Harbor” is on[\s\S]*dark side[\s\S]*Brazilian Portuguese/);
    assert.doesNotMatch(wishOf("Warmer", { ...around, goesOn: true }), /Harbor|see_picture/);
    for (const goesOn of [true, false]) {
        assert.match(wishOf("Like this", { ...around, goesOn, hasPictures: true }), /call see_picture before/);
    }
});

test("what a program is told leads to Glint, in the way that each writes it", () => {
    const way = { command: "C:\\Program Files\\Glint\\Glint.exe", args: ["agent", "theme-studio"] };
    for (const { id, language, write } of PROGRAMS) {
        const text = write(way);
        if (language === "json") {
            const [server] = Object.values<typeof way>(JSON.parse(text).mcpServers);
            assert.deepEqual([server.command, server.args], [way.command, way.args], id);
        } else if (language === "toml") {
            assert.match(text, /^command = "C:\\\\Program Files\\\\Glint\\\\Glint\.exe"$/m, id);
        } else {
            assert.ok(text.endsWith(' "C:\\Program Files\\Glint\\Glint.exe" agent theme-studio'), id);
        }
    }
});
