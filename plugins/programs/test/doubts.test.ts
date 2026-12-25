// Tests what the list “Updates” says when winget or Scoop couldn't look for all newer versions.

import assert from "node:assert/strict";
import { test } from "node:test";
import { startPc, wingetTable, type Package } from "./pc.ts";

const scoop = (): Package[] => [{ id: "ripgrep", version: "15.0.0", newest: "15.1.0" }];

test("a Scoop that couldn't look for new lists says so, and nothing is called up to date then", async () => {
    // What it writes without the internet, and without Git.
    for (const status of ["\r\n", "Everything is ok!\r\n"]) {
        const { glint } = await startPc({ winget: [], scoop: scoop(), instead: { "scoop status": status } });
        const page = await glint.place("Programs");
        const doubt = "Scoop couldn't look for new lists of programs, so newer versions can be missing";
        assert.deepEqual([page.texts, page.buttons], [[doubt], ["Get new lists", "Look again"]]);
    }
});

test("when Scoop fails to look for newer versions, the page says why, and its programs are listed", async () => {
    const failed = { text: "ERROR The repository is broken.\r\n", code: 1 };
    const { glint } = await startPc({ winget: [], scoop: scoop(), instead: { "scoop status": failed } });
    const page = await glint.place("Programs");
    assert.ok(page.texts.includes("Scoop: The repository is broken."));
    assert.ok(!page.texts.includes("Everything is up to date"));
    await page.fill("Show", "Installed");
    assert.deepEqual(page.rows, [["ripgrep", "15.0.0", "Scoop"]]);
});

test("where winget can't reach a source, its words say so, and nothing is called up to date then", async () => {
    const list = wingetTable(["Name", "Id", "Version", "Source"], [["Tool", "Some.Tool", "1.0.", "winget"]]);
    const textsWith = async (above: string) => {
        const { glint } = await startPc({ winget: [], instead: { "winget list": `${above}\r\n${list}` } });
        const page = await glint.place("Programs");
        const { texts } = page;
        await page.fill("Show", "Installed");
        assert.deepEqual(page.rows, [["Tool", "1.0.", "winget"]]);
        return texts;
    };
    for (const words of [
        "Failed in attempting to update the source: winget",
        "Errore durante la ricerca nell'origine; i risultati non verranno inclusi: 'msstore'",
        "尝试更新源失败： winget",
        "원본을 업데이트하지 못했습니다. winget",
    ]) {
        assert.deepEqual(await textsWith(words), [`winget: ${words}`]);
    }
    // Its terms stand there, too, right after the person agreed to them.
    const terms = [
        "The `msstore` source requires that you view the following agreements before using.",
        "Terms of Transaction: https://aka.ms/microsoft-store-terms-of-transaction",
        'The source requires the current region to be sent to the service to function properly (ex. "US").',
    ];
    assert.deepEqual(await textsWith(terms.join("\r\n")), ["Everything is up to date"]);
});
