// Tests which words of winget and Scoop are kept, and what is said when one of them is old or broken.

import assert from "node:assert/strict";
import { test } from "node:test";
import { changes, startPc, until, type Package } from "./pc.ts";

const winget = (): Package[] => [{ id: "7zip.7zip", name: "7-Zip", version: "26.01", newest: "26.06" }];

/** Updates 7-Zip while winget writes this, and gives what the page has of it. */
async function wordsOf(text: string, code = 0, errors = ""): Promise<string[]> {
    const instead = { "winget upgrade --exact": { text, code, errors } };
    const { glint } = await startPc({ winget: winget(), instead });
    const page = await glint.place("Programs");
    await page.press("Update 1 program");
    await until(() => page.buttons.includes("Back"));
    const words = page.texts.find((text) => text.startsWith("```")) ?? "";
    return words.split("\n").slice(1, -1);
}

test("the bars and spinners that winget draws aren't among its words", async () => {
    // The spinner, and a bar that is drawn over itself, as winget writes them into a pipe.
    const drawn =
        "\r   - \r   \\ \r   | \r   / \r                                    \r" +
        "Found 7-Zip [7zip.7zip] Version 26.06\r\n" +
        "Downloading https://example.com/7z.msi\r\n" +
        "\r  ██████▒▒▒▒▒▒▒▒▒▒▒▒▒▒  1.00 MB / 1.90 MB\r  ████████████████████  1.90 MB / 1.90 MB\r\n" +
        "Successfully installed\r\n";
    assert.deepEqual(
        (await wordsOf(drawn)).filter((line) => line !== ""),
        ["Found 7-Zip [7zip.7zip] Version 26.06", "Downloading https://example.com/7z.msi", "Successfully installed"],
    );
});

test("what a program says of its errors stands below its other words, without colors", async () => {
    assert.deepEqual(await wordsOf("\u001b[32;1mStarting\u001b[0m\r\n", 1, "It is broken\r\n"), [
        "Starting",
        "It is broken",
    ]);
});

test("where Windows doesn't start winget, what it says of that is the reason, and Scoop goes on", async () => {
    const { glint } = await startPc({
        winget: winget(),
        scoop: [{ id: "ripgrep", version: "15.0.0", newest: "15.1.0" }],
        instead: { "winget upgrade --exact": () => Promise.reject(new Error("The file is in use by another program")) },
    });
    const page = await glint.place("Programs");
    await page.press("Update 2 programs");
    await until(() => page.buttons.includes("Back"));
    assert.deepEqual(page.rows, [
        ["7-Zip", "Update to 26.06", { chip: "failed", tone: "bad" }, "The file is in use by another program"],
        ["ripgrep", "Update to 15.1.0", { chip: "done", tone: "good" }, ""],
    ]);
    assert.deepEqual(glint.log, []);
});

test("a winget that is too old to write long names in full says that programs are missing", async () => {
    const list =
        "Name              Id                             Version Source\r\n" +
        "--------------------------------------------------------------\r\n" +
        "7-Zip             7zip.7zip                      26.06   winget\r\n" +
        "Visual Studio Co… Microsoft.VisualStudio.Commun… 18.2    winget\r\n";
    const { glint } = await startPc({ winget: [], instead: { "winget list": list } });
    const page = await glint.place("Programs");
    assert.ok(page.texts.some((text) => text.includes("This winget is old")));
    await page.fill("Show", "Installed");
    assert.deepEqual(page.rows, [["7-Zip", "26.06", "winget"]]);
});

test("a Scoop that is broken says so, and nothing is called up to date then", async () => {
    const instead = { "scoop export": { text: "Get-Content: Access is denied.\r\n", code: 1 } };
    const { glint, asked } = await startPc({ winget: [], scoop: [], instead });
    const page = await glint.place("Programs");
    assert.ok(page.texts.includes("Scoop doesn't say what it has: Get-Content: Access is denied."));
    assert.ok(!page.texts.includes("Everything is up to date"));
    assert.deepEqual(changes(asked), []);
});
