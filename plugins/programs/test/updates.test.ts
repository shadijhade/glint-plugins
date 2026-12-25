// Tests the list “Updates”: what is on it, and what comes of each program.

import assert from "node:assert/strict";
import { test } from "node:test";
import { changes, startPc, until, untilDone, wingetTable, type Package } from "./pc.ts";

const winget = (): Package[] => [
    { id: "7zip.7zip", name: "7-Zip", version: "26.01", newest: "26.06" },
    { id: "Git.Git", name: "Git", version: "2.56.1", newest: "2.56.1" },
    { id: "VideoLAN.VLC", name: "VLC media player", version: "3.0.21", newest: "3.0.24" },
    { id: "Discord.Discord", name: "Discord", version: "1.0.9251", newest: "1.0.9275", updatesItself: true },
    { id: "Google.CloudSDK", name: "Google Cloud SDK", version: "Unknown", newest: "596.0.1" },
];
const scoop = (): Package[] => [
    { id: "ripgrep", version: "15.0.0", newest: "15.1.0" },
    { id: "neovim", version: "0.11.4", newest: "0.12.0", info: "Held package" },
];

test("the place begins with what there is a newer version of, and ticks what a person wants to update", async () => {
    const { glint, asked } = await startPc({ winget: winget(), scoop: scoop() });
    const page = await glint.place("Programs");
    assert.deepEqual(page.rows, [
        ["7-Zip", "26.01", "26.06", "winget"],
        ["ripgrep", "15.0.0", "15.1.0", "Scoop"],
        ["VLC media player", "3.0.21", "3.0.24", "winget"],
        ["Google Cloud SDK", "", "596.0.1", "winget"],
        ["Discord", "1.0.9251", "1.0.9275", "winget"],
    ]);
    const { groups } = page.blocks.find((block) => block.table).table;
    assert.deepEqual(groups, [
        [0, "Newer versions"],
        [3, "The version on this PC isn't known"],
        [4, "These update themselves"],
    ]);
    assert.deepEqual(page.ticked.table, [0, 1, 2]);
    assert.ok(page.buttons.includes("Update 3 programs"));
    assert.deepEqual(changes(asked), []);
});

test("where there is nothing newer, the page says that and no more", async () => {
    const { glint } = await startPc({ winget: winget().slice(1, 2) });
    const page = await glint.place("Programs");
    assert.deepEqual(page.texts, ["Everything is up to date"]);
    assert.deepEqual(page.buttons, ["Look again"]);
    assert.deepEqual(page.rows, []);
});

test("what winget is asked about anew can't be updated meanwhile", async () => {
    const { promise, resolve } = Promise.withResolvers<void>();
    let isSlow = false;
    const row = ["7-Zip", "7zip.7zip", "26.01", "26.06", "winget"];
    const list = async () => {
        if (isSlow) await promise;
        return wingetTable(["Name", "Id", "Version", "Available", "Source"], [row]);
    };
    const { glint } = await startPc({ winget: winget().slice(0, 1), instead: { "winget list": list } });
    const page = await glint.place("Programs");
    const isAsked = () => page.blocks.some(({ progress }) => progress?.text === "Looking for newer versions");
    assert.ok(!isAsked());
    isSlow = true;
    await page.press("Look again");
    assert.ok(isAsked());
    await assert.rejects(page.press("Look again"), /can't be pressed now/);
    await assert.rejects(page.press("Update 1 program"), /can't be pressed now/);
    resolve();
    await until(() => !isAsked());
    await page.press("Update 1 program");
});

test("the ticked programs are updated one after another, and the page shows what came of it", async () => {
    const { glint, asked } = await startPc({ winget: winget(), scoop: scoop() });
    const page = await glint.place("Programs");
    asked.length = 0;
    await page.press("Update 3 programs");
    await until(() => page.buttons.includes("Back"));
    assert.deepEqual(changes(asked), [
        "winget upgrade --exact --id 7zip.7zip --source winget --disable-interactivity",
        "scoop update ripgrep",
        "winget upgrade --exact --id VideoLAN.VLC --source winget --disable-interactivity",
    ]);
    assert.deepEqual(page.rows[1], ["ripgrep", "Update to 15.1.0", { chip: "done", tone: "good" }, ""]);
    assert.ok(page.texts.includes("All is done"));
    assert.deepEqual(page.notices, ["All is done"]);
    assert.deepEqual(page.buttons, ["Back"]);

    await untilDone(page);
    assert.deepEqual(
        page.rows.map(([name]) => name),
        ["Google Cloud SDK", "Discord"],
    );
    assert.deepEqual(glint.log, []);
});

test("one that fails says why and what to do, and doesn't stop the others", async () => {
    const { glint, asked } = await startPc({
        winget: winget(),
        scoop: scoop(),
        instead: {
            "winget upgrade --exact --id 7zip.7zip": {
                text: "Installer failed with exit code: 1223\r\n",
                code: 0x8a150006,
            },
            "scoop update ripgrep":
                'ERROR The following instances of "ripgrep" are still running. Close them and try again.\r\n',
        },
    });
    const page = await glint.place("Programs");
    await page.press("Update 3 programs");
    await until(() => page.buttons.includes("Back"));
    const failed = { chip: "failed", tone: "bad" };
    assert.deepEqual(page.rows, [
        ["7-Zip", "Update to 26.06", failed, "Windows asked for permission, and the answer was no"],
        ["ripgrep", "Update to 15.1.0", failed, "It is running. Close it, then try again"],
        ["VLC media player", "Update to 3.0.24", { chip: "done", tone: "good" }, ""],
    ]);
    assert.ok(page.texts.includes("1 of 3 are done"));
    assert.deepEqual(page.buttons, ["Back", "Try the rest again"]);
    // What winget wrote is there to be read, and what Scoop wrote once that is chosen.
    assert.ok(page.texts.some((text) => text.includes("Installer failed with exit code: 1223")));
    await page.tick(1);
    assert.ok(page.texts.some((text) => text.includes("still running. Close them")));

    asked.length = 0;
    await page.press("Try the rest again");
    await until(() => page.buttons.includes("Back"));
    assert.deepEqual(
        changes(asked).map((command) => command.split(" ").at(command.startsWith("scoop") ? 2 : 4)),
        ["7zip.7zip", "ripgrep"],
    );
});

test("why a single program wasn't updated is said in one sentence", async () => {
    const { glint } = await startPc({ winget: winget(), instead: { "winget upgrade --exact": { code: 0x8a150101 } } });
    const page = await glint.place("Programs");
    await page.open(0);
    await page.press("Update");
    await until(() => page.buttons.includes("Back"));
    const sentence = "7-Zip: It is running. Close it, then try again";
    assert.deepEqual(page.notices, [sentence]);
    // winget wrote nothing that could be read.
    assert.deepEqual(page.texts, [sentence]);
});

test("the person can stop after the program that is being updated, which isn't cut off", async () => {
    const { promise, resolve } = Promise.withResolvers<string>();
    const { glint } = await startPc({
        winget: [...winget(), { id: "Zoom.Zoom", name: "Zoom", version: "7.2.5", newest: "7.3.0" }],
        scoop: scoop(),
        instead: {
            "winget upgrade --exact --id 7zip.7zip": { text: "It doesn't work\r\n", code: 1 },
            "scoop update ripgrep": () => promise,
        },
    });
    const page = await glint.place("Programs");
    await page.press("Update 4 programs");
    const progress = () => page.blocks.find((block) => block.progress)?.progress;
    const states = () => page.rows.map(([, , state]) => state.chip);
    await until(() => progress()?.text?.startsWith("ripgrep"));
    // One that failed counts, too, as nothing more happens to it.
    assert.deepEqual(progress(), { done: 1, of: 4, text: "ripgrep: Update to 15.1.0" });
    assert.deepEqual(states(), ["failed", "under way", "waits", "waits"]);

    await page.press("Stop after this one");
    await assert.rejects(page.press("Stop after this one"), /can't be pressed now/);
    resolve("'ripgrep' (15.1.0) was installed successfully!\r\n");
    await until(() => page.buttons.includes("Back"));
    assert.deepEqual(states(), ["failed", "done", "not begun", "not begun"]);
    assert.deepEqual(page.buttons, ["Back", "Try the rest again"]);
});

test("a program that is skipped stays out of the updates until the person wants it again", async () => {
    const pc = { winget: winget() };
    const first = await startPc(pc);
    const page = await first.glint.place("Programs");
    await page.open(0);
    assert.equal(page.title, "7-Zip");
    await page.press("Skip this one");
    assert.deepEqual(page.rows.at(-1), ["7-Zip", "26.01", "26.06", "winget"]);
    assert.ok(page.buttons.includes("Update 1 program"));

    const stored = Object.fromEntries(first.glint.stored);
    const { glint } = await startPc(pc, { stored });
    const later = await glint.place("Programs");
    assert.deepEqual(later.rows[0][0], "VLC media player");
    await later.open(3);
    await later.press("Don't skip it any more");
    assert.deepEqual(later.rows[0][0], "7-Zip");
    assert.deepEqual(glint.stored.get("skipped"), []);
});

test("a program that is here twice has a tick for each", async () => {
    const runtime = (name: string, version: string, newest: string) => {
        return { id: "Microsoft.DotNet.Runtime", name: `.NET Runtime ${name}`, version, newest };
    };
    const twice = [runtime("8 x64", "8.0.22", "8.0.23"), runtime("8 x86", "8.0.22", "8.0.23")];
    const { glint } = await startPc({ winget: [...twice, runtime("10", "10.0.1", "10.0.2")] });
    const page = await glint.place("Programs");
    assert.deepEqual(page.ticked.table, [0, 1, 2]);
    await page.untick(1);
    assert.deepEqual(page.ticked.table, [0, 2]);
    await page.untick(2);
    assert.deepEqual(page.ticked.table, [0]);
    // Another look finds the same ones.
    await page.press("Look again");
    await until(() => !page.blocks.some(({ progress }) => progress));
    assert.deepEqual(page.ticked.table, [0]);
});

test("the menu of a program updates it alone, or skips it, whatever is ticked", async () => {
    const { glint, asked } = await startPc({ winget: winget(), scoop: scoop() });
    const page = await glint.place("Programs");
    assert.deepEqual(page.menu(0), ["Show more", "Update", "Skip this one", "Remove…"]);
    // The person has a say in the ticks, which one that is skipped loses nonetheless.
    await page.tick(3);
    await page.choose("Skip this one", 0);
    assert.deepEqual(page.rows.at(-1)?.[0], "7-Zip");
    assert.ok(page.buttons.includes("Update 3 programs"));
    assert.deepEqual(page.menu(4), ["Show more", "Update", "Don't skip it any more", "Remove…"]);
    await page.choose("Don't skip it any more", 4);
    assert.ok(page.buttons.includes("Update 4 programs"));
    await page.choose("Update", 2);
    await untilDone(page);
    assert.deepEqual(changes(asked), [
        "winget upgrade --exact --id VideoLAN.VLC --source winget --disable-interactivity",
    ]);
});

test("Glint is updated only when somebody ticks it, and last, as it closes then", async () => {
    const glints = { id: "shadijhade.Glint", name: "Glint", version: "0.27.0", newest: "0.28.0" };
    const music = { id: "Spotify.Spotify", name: "Spotify", version: "1.2", newest: "1.3", updatesItself: true };
    const { glint, asked } = await startPc({ winget: [glints, ...winget(), music] });
    const page = await glint.place("Programs");
    assert.deepEqual(
        page.rows.map(([name]) => name),
        ["7-Zip", "VLC media player", "Google Cloud SDK", "Discord", "Glint", "Spotify"],
    );
    assert.deepEqual(page.ticked.table, [0, 1]);
    await page.tick(3, 4, 5);
    await page.press("Update 5 programs");
    await until(() => page.buttons.includes("Back"));
    assert.deepEqual(
        changes(asked).map((command) => command.split(" ")[4]),
        ["7zip.7zip", "VideoLAN.VLC", "Discord.Discord", "Spotify.Spotify", "shadijhade.Glint"],
    );
});

test("a version that nobody knows is updated once the person ticks it", async () => {
    const { glint, asked } = await startPc({ winget: winget().slice(4) });
    const page = await glint.place("Programs");
    assert.deepEqual(page.ticked.table, []);
    await assert.rejects(page.press("Update"), /can't be pressed now/);
    await page.tick(0);
    await page.press("Update 1 program");
    await until(() => page.buttons.includes("Back"));
    assert.deepEqual(changes(asked), [
        "winget upgrade --exact --id Google.CloudSDK --source winget --include-unknown --disable-interactivity",
    ]);
});

test("a program with terms is updated only after the person has read them and agreed", async () => {
    const [first, second] = ["7zip.7zip", "VideoLAN.VLC"].map(
        (id) => `winget upgrade --exact --id ${id} --source winget`,
    );
    const terms = "The publisher requires that you view these terms: https://example.com/terms\r\n";
    const { glint, asked } = await startPc({
        winget: winget(),
        instead: {
            [`${first} --disable-interactivity`]: { text: terms, code: 0x8a150041 },
            [second]: { text: "It doesn't work\r\n", code: 1 },
        },
    });
    const page = await glint.place("Programs");
    async function press(button: string) {
        asked.length = 0;
        await page.press(button);
        await until(() => page.buttons.includes("Back"));
        return changes(asked);
    }
    await press("Update 2 programs");
    assert.equal(page.rows[0][3], "It has terms that you have to agree to first");
    assert.ok(page.texts.some((text) => text.includes("https://example.com/terms")));

    // To try again isn't to agree, and what has no terms is never agreed to.
    const asBefore = [`${first} --disable-interactivity`, `${second} --disable-interactivity`];
    assert.deepEqual(await press("Try the rest again"), asBefore);
    assert.deepEqual(await press("Agree to the terms and try again"), [
        `${first} --accept-package-agreements --disable-interactivity`,
        `${second} --disable-interactivity`,
    ]);
    assert.ok(page.texts.includes("1 of 2 are done"));
    assert.deepEqual(page.buttons, ["Back", "Try the rest again"]);
});

test("nothing comes from winget's sources before the person has agreed to their terms", async () => {
    let isAgreed = false;
    const terms = { text: "The `msstore` source has terms: https://aka.ms/terms\r\n", code: 0x8a150046 };
    const programs = {
        winget(args: string[]) {
            isAgreed ||= args.includes("--accept-source-agreements");
            return isAgreed ? "" : terms;
        },
    };
    const { glint } = await startPc({}, { programs });
    const page = await glint.place("Programs");
    assert.ok(page.texts.some((text) => text.includes("https://aka.ms/terms")));
    assert.ok(!isAgreed);
    await page.press("I agree");
    assert.ok(isAgreed);
    assert.ok(page.texts.includes("Everything is up to date"));
});

test("without winget the page says where to get it, and Scoop is used nonetheless", async () => {
    const { glint } = await startPc({ scoop: scoop() });
    const page = await glint.place("Programs");
    assert.ok(page.texts.includes("winget isn't on this PC"));
    assert.deepEqual(page.rows, [["ripgrep", "15.0.0", "15.1.0", "Scoop"]]);
    assert.deepEqual(glint.log, []);
});

test("where there is neither winget nor Scoop, nothing is called up to date", async () => {
    const { glint } = await startPc({});
    const page = await glint.place("Programs");
    assert.deepEqual(page.texts, [
        "winget isn't on this PC",
        "It comes with “App Installer” from the [Microsoft Store](https://apps.microsoft.com/detail/9nblggh4nns1).",
    ]);
    await page.fill("Show", "Take along");
    await assert.rejects(page.press("Save the list…"), /can't be pressed now/);
});

test("a winget with only one source doesn't name it, so nothing else is taken for one", async () => {
    const { glint, asked } = await startPc({ winget: winget().map((one) => ({ ...one, source: "" })) });
    const page = await glint.place("Programs");
    assert.deepEqual(page.rows[0], ["7-Zip", "26.01", "26.06", "winget"]);
    await page.press("Update 2 programs");
    await untilDone(page);
    assert.deepEqual(changes(asked), [
        "winget upgrade --exact --id 7zip.7zip --disable-interactivity",
        "winget upgrade --exact --id VideoLAN.VLC --disable-interactivity",
    ]);
    const tool = { id: "Some.Tool", name: "Some Tool", version: "v1", newest: "v2", source: "" };
    const other = await startPc({ winget: [tool] });
    assert.deepEqual((await other.glint.place("Programs")).rows, [["Some Tool", "v1", "v2", "winget"]]);
});

test("Scoop gets new lists when its own are old", async () => {
    const old = "WARN  Scoop bucket(s) out of date. Run 'scoop update' to get the latest changes.\r\n";
    const { glint, asked } = await startPc({ winget: [], scoop: scoop(), instead: { "scoop status": old } });
    const page = await glint.place("Programs");
    assert.ok(page.texts.includes("Scoop's lists of programs are old, so newer versions can be missing"));
    assert.ok(!page.texts.includes("Everything is up to date"));
    await page.press("Get new lists");
    await until(() => page.buttons.includes("Back"));
    assert.deepEqual(changes(asked), ["scoop update"]);
    assert.ok(page.texts.includes("All is done"));
});

test("when winget fails, its reason is on the page", async () => {
    const text = "Failed in attempting to open the source.\r\n";
    const { glint } = await startPc({ winget: [], instead: { "winget list": { text, code: 0x8a15004b - 2 ** 32 } } });
    const page = await glint.place("Programs");
    assert.ok(page.texts.includes("winget can't reach its sources. Look at your connection, then try again"));
});

test("what is under way when the page is closed is done to its end, and nothing after it", async () => {
    const { promise, resolve } = Promise.withResolvers<void>();
    const [begun, ended]: string[][] = [[], []];
    async function* winget([command, option, , id]: string[]) {
        const rows = [
            ["7-Zip", "7zip.7zip", "26.01", "26.06", "winget"],
            ["VLC", "VideoLAN.VLC", "3.0.21", "3.0.24", "winget"],
        ];
        if (command === "list") return "";
        if (option !== "--exact") return wingetTable(["Name", "Id", "Version", "Available", "Source"], rows);
        begun.push(id);
        yield "Installing\r\n";
        await promise;
        yield "Nearly done\r\n";
        ended.push(id);
        return "Successfully installed\r\n";
    }
    const { glint } = await startPc({}, { programs: { winget } });
    const page = await glint.place("Programs");
    await page.press("Update 2 programs");
    await until(() => page.texts.some((text) => text.includes("Installing")));
    await page.close();
    resolve();
    await new Promise((resume) => setTimeout(resume, 20));
    assert.deepEqual([begun, ended], [["7zip.7zip"], ["7zip.7zip"]]);
    assert.deepEqual(glint.log, []);
});

test("a page that is closed halfway ends without a fault", async () => {
    const { glint, asked } = await startPc({
        winget: winget(),
        instead: { "winget upgrade --exact": () => new Promise<string>(() => {}) },
    });
    const page = await glint.place("Programs");
    await page.press("Update 2 programs");
    await until(() => changes(asked).length === 1);
    await page.close();
    await new Promise((resume) => setTimeout(resume, 20));
    assert.equal(changes(asked).length, 1);
    assert.deepEqual(glint.log, []);
});
