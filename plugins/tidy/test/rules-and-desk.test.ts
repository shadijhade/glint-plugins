// Tests for Custom Rules (including Rename + Move in one plan), Sidebar Desk, Drop-to-Tidy, live Marks, and Ctrl+K Search.

import assert from "node:assert/strict";
import { test } from "node:test";
import { startGlint } from "glint/test";
import main from "../main.ts";
import manifest from "../plugin.json" with { type: "json" };

test("Custom rules can rename and move in one plan, and export/import JSON cleanly", async () => {
    const glint = await startGlint({
        plugin: main,
        manifest,
        files: {
            "C:\\Downloads\\Acme_Invoice.pdf": { data: "pdf", modified: new Date(2026, 6, 4) },
            "C:\\Downloads\\Screenshot 2026-07-04.png": { data: "png", modified: new Date(2026, 6, 4) },
        },
    });

    const page = await glint.run("Tidy up…", "C:\\Downloads");
    await page.tab("Custom rules");
    await page.press("Load starter rules");

    // Copy JSON exports the loaded rules.
    await page.press("Copy JSON");
    assert.equal(glint.copied.length, 1);
    assert.match(glint.copied[0], /"tidyRules": 1/);

    // Starter rule renames + moves the invoice in a single plan, and moves the screenshot.
    await page.press("Apply 2 changes…");
    assert.equal(glint.has("C:\\Downloads\\Paperwork\\2026\\2026-07-04 Acme Invoice.pdf"), true);
    assert.equal(glint.has("C:\\Downloads\\Screenshots\\2026-07\\Screenshot 2026-07-04.png"), true);
});

test("live folder marks appear only on pinned Tidy Desk folders and respect the badges toggle", async () => {
    const glint = await startGlint({
        plugin: main,
        manifest,
        files: {
            "C:\\Downloads\\Screenshot 2026-12-01.png": "img",
            "C:\\Downloads\\archive.zip": "zip",
            "C:\\Projects\\readme.md": "hi",
        },
    });

    // Unpinned folders stay completely quiet.
    assert.deepEqual(await glint.marks("C:\\Downloads"), {});
    assert.deepEqual(await glint.marks("C:\\Projects"), {});

    // Pin C:\Downloads via Save to Desk.
    const page = await glint.run("Tidy up…", "C:\\Downloads");
    await page.press("Save to Desk");
    await page.close();

    const marks = await glint.marks("C:\\Downloads");
    assert.equal(marks["."]?.text, "2 to tidy");
    assert.equal(marks["archive.zip"]?.text, "→ Archives");
    // Unpinned folder is still quiet.
    assert.deepEqual(await glint.marks("C:\\Projects"), {});

    // Turn live badges off in the sidebar Desk place.
    const desk = await glint.place("Tidy");
    await desk.fill("desk-badges", false);
    assert.deepEqual(await glint.marks("C:\\Downloads"), {});
});

test("Sidebar Tidy Desk adds folders, sweeps all desks, handles Drop-to-Tidy, logs History, and answers Ctrl+K", async () => {
    const glint = await startGlint({
        plugin: main,
        manifest,
        picks: ["C:\\Downloads"],
        files: {
            "C:\\Downloads\\notes.pdf": "doc",
            "C:\\Downloads\\clip.mp4": "vid",
            "C:\\Loose\\song.mp3": "audio",
        },
    });

    const desk = await glint.place("Tidy");
    await desk.press("Add folder…");
    assert.equal(desk.list("desks-table").rows.length, 1);
    assert.ok(desk.buttons.includes("Sweep all (2)…"));

    // Ctrl+K search (`tidy downloads`) finds the saved desk and opens its workbench.
    const found = await glint.search("tidy downloads");
    const hit = found.find((entry) => entry.title === "Tidy Downloads");
    assert.ok(hit);
    const openedFromSearch = await glint.choose(hit);
    assert.equal(openedFromSearch?.title, "Tidy Downloads");
    await openedFromSearch?.close();

    // Sweep all executes both moves and logs a History entry.
    await desk.press("Sweep all (2)…");
    assert.equal(glint.has("C:\\Downloads\\Documents\\notes.pdf"), true);
    assert.equal(glint.has("C:\\Downloads\\Videos\\clip.mp4"), true);

    await desk.tab("History");
    assert.equal(desk.list("history-table").rows.length, 1);

    // Dropping a loose file onto the Tidy sidebar page opens the workbench for it.
    await desk.drop("C:\\Loose\\song.mp3");
    assert.equal(desk.title, "Tidy Loose");
    await desk.press("Apply 1 change…");
    assert.equal(glint.has("C:\\Loose\\Audio\\song.mp3"), true);
});
