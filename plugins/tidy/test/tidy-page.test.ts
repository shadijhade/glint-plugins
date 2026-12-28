// End-to-end UI tests for the Tidy workbench: built-in recipes, Spring Clean hash check, Unbox, Undo/Redo, and refusal.

import assert from "node:assert/strict";
import { test } from "node:test";
import { startGlint } from "glint/test";
import main from "../main.ts";
import manifest from "../plugin.json" with { type: "json" };

const OLD = Date.now() - 45 * 86_400_000;
const FRESH = Date.now() - 60_000;
const YESTERDAY = Date.now() - 3 * 86_400_000;

test("Downloads Desk sorts screenshots, paperwork, installers, and stale temp files while sparing active downloads", async () => {
    const glint = await startGlint({
        plugin: main,
        manifest,
        files: {
            "C:\\Downloads\\Screenshot 2026-12-01.png": { data: "img", modified: new Date(2026, 11, 1) },
            "C:\\Downloads\\Acme_Invoice.pdf": { data: "pdf", modified: new Date(2026, 5, 10) },
            "C:\\Downloads\\AppSetup.exe": { data: "bin", modified: OLD },
            "C:\\Downloads\\broken.zip.crdownload": { data: "part", modified: YESTERDAY },
            "C:\\Downloads\\active.iso.crdownload": { data: "downloading", modified: FRESH },
            "C:\\Downloads\\notes.md": { data: "# hello", modified: YESTERDAY },
        },
    });

    const page = await glint.run("Tidy up…", "C:\\Downloads");
    assert.ok(page.buttons.some((b) => b.startsWith("Apply 5 changes")));
    await page.press("Apply 5 changes…");

    assert.equal(glint.has("C:\\Downloads\\Screenshots\\2026-12\\Screenshot 2026-12-01.png"), true);
    assert.equal(glint.has("C:\\Downloads\\Paperwork\\2026\\Acme_Invoice.pdf"), true);
    assert.equal(glint.has("C:\\Downloads\\Installers\\AppSetup.exe"), true);
    assert.equal(glint.has("C:\\Downloads\\Documents\\notes.md"), true);
    assert.equal(glint.has("C:\\Downloads\\broken.zip.crdownload"), false);
    // Active download (< 1 day old) must stay untouched.
    assert.equal(glint.has("C:\\Downloads\\active.iso.crdownload"), true);
});

test("Topic Clusters groups project files into folders and leaves unique files untouched", async () => {
    const glint = await startGlint({
        plugin: main,
        manifest,
        files: {
            "C:\\Drop\\atlas_logo.png": "a",
            "C:\\Drop\\atlas-spec.pdf": "b",
            "C:\\Drop\\atlas_notes.md": "c",
            "C:\\Drop\\standalone.txt": "d",
        },
    });

    const page = await glint.run("Tidy up…", "C:\\Drop");
    await page.fill("recipe", "clusters");
    await page.press("Apply 3 changes…");

    assert.equal(glint.has("C:\\Drop\\Atlas\\atlas_logo.png"), true);
    assert.equal(glint.has("C:\\Drop\\Atlas\\atlas-spec.pdf"), true);
    assert.equal(glint.has("C:\\Drop\\Atlas\\atlas_notes.md"), true);
    assert.equal(glint.has("C:\\Drop\\standalone.txt"), true);
});

test("Unbox Wrappers lifts single nested files and recycles the empty wrapper folders", async () => {
    const glint = await startGlint({
        plugin: main,
        manifest,
        files: {
            "C:\\Drop\\guide-pack\\guide-pack\\guide.pdf": "pdf",
            "C:\\Drop\\multi-pack\\a.txt": "a",
            "C:\\Drop\\multi-pack\\b.txt": "b",
        },
    });

    const page = await glint.run("Tidy up…", "C:\\Drop");
    await page.fill("recipe", "unbox");
    await page.press("Apply 1 change…");

    assert.equal(glint.has("C:\\Drop\\guide.pdf"), true);
    assert.equal(glint.has("C:\\Drop\\guide-pack"), false);
    assert.equal(glint.has("C:\\Drop\\multi-pack\\a.txt"), true);
});

test("Spring Clean verifies numbered copies by BLAKE3 hash and spares differing copies and .git", async () => {
    const glint = await startGlint({
        plugin: main,
        manifest,
        files: {
            "C:\\Downloads\\report.pdf": "exact same bytes",
            "C:\\Downloads\\report (1).pdf": "exact same bytes",
            "C:\\Downloads\\notes.txt": "version one",
            "C:\\Downloads\\notes (1).txt": "version two (edited!)",
            "C:\\Downloads\\old-setup.msi": { data: "installer", modified: OLD },
            "C:\\Downloads\\new-setup.msi": { data: "fresh", modified: FRESH },
            "C:\\Downloads\\EmptyBox\\": null,
            "C:\\Downloads\\.git\\": null,
        },
    });

    const page = await glint.run("Spring clean…", "C:\\Downloads");
    assert.ok(page.buttons.some((b) => b.startsWith("Apply 3 changes")));
    await page.press("Apply 3 changes…");

    assert.equal(glint.has("C:\\Downloads\\report.pdf"), true);
    assert.equal(glint.has("C:\\Downloads\\report (1).pdf"), false);
    // Different content -> kept!
    assert.equal(glint.has("C:\\Downloads\\notes (1).txt"), true);
    // Old installer recycled, fresh installer kept.
    assert.equal(glint.has("C:\\Downloads\\old-setup.msi"), false);
    assert.equal(glint.has("C:\\Downloads\\new-setup.msi"), true);
    // EmptyBox recycled, .git preserved.
    assert.equal(glint.has("C:\\Downloads\\EmptyBox"), false);
    assert.equal(glint.has("C:\\Downloads\\.git"), true);
});

test("supports skipping items/groups with Undo & Redo, individual file selection, and plan refusal", async () => {
    const glint = await startGlint({
        plugin: main,
        manifest,
        agrees: () => false,
        files: {
            "C:\\Work\\a.pdf": "1",
            "C:\\Work\\b.pdf": "2",
            "C:\\Work\\c.png": "3",
        },
    });

    const page = await glint.run("Tidy up…", "C:\\Work\\a.pdf", "C:\\Work\\b.pdf", "C:\\Work\\c.png");
    await page.choose("Skip this group", 0);
    assert.ok(page.buttons.includes("Apply 1 change…"));

    // Undo restores all 3 selected changes.
    await page.press("Undo");
    assert.ok(page.buttons.includes("Apply 3 changes…"));

    // Redo skips the group again.
    await page.press("Redo");
    assert.ok(page.buttons.includes("Apply 1 change…"));

    // Declining Glint's confirmation leaves files untouched and keeps the dialog open.
    await page.press("Apply 1 change…");
    assert.equal(page.isOpen, true);
    assert.equal(glint.has("C:\\Work\\c.png"), true);
});

test("Skipped tab surfaces hidden files and links, and Include hidden brings hidden files in", async () => {
    const glint = await startGlint({
        plugin: main,
        manifest,
        files: {
            "C:\\Box\\visible.pdf": "a",
            "C:\\Box\\secret.pdf": { data: "b", isHidden: true },
            "C:\\Box\\shortcut.pdf": { data: "c", isLink: true },
        },
    });

    const page = await glint.run("Tidy up…", "C:\\Box");
    assert.ok(page.tabs.includes("Skipped (2)"));
    await page.tab("Skipped (2)");
    assert.equal(page.list("skipped-table").rows.length, 2);

    await page.tab("Recipes");
    await page.fill("include-hidden", true);
    assert.ok(page.buttons.includes("Apply 2 changes…"));
});

test("Timeline Archive respects olderThanDays and Age shelves, and Name Polish renames cleanly", async () => {
    const glint = await startGlint({
        plugin: main,
        manifest,
        files: {
            "C:\\Archive\\recent.pdf": { data: "new", modified: FRESH },
            "C:\\Archive\\old.pdf": { data: "old", modified: OLD },
            "C:\\Polish\\Copy of Quarterly%20Report.pdf.pdf": { data: "doc", modified: OLD },
        },
    });

    const page = await glint.run("Tidy up…", "C:\\Archive");
    await page.fill("recipe", "timeline");
    await page.fill("time-style", "shelves");
    await page.fill("time-older", 14);
    // Only old.pdf (> 14 days) is moved; recent.pdf stays loose.
    await page.press("Apply 1 change…");
    assert.equal(glint.has("C:\\Archive\\recent.pdf"), true);
    assert.equal(glint.has("C:\\Archive\\old.pdf"), false);

    const polishPage = await glint.run("Tidy up…", "C:\\Polish");
    await polishPage.fill("recipe", "polish");
    await polishPage.fill("polish-case", "title");
    await polishPage.press("Apply 1 change…");
    assert.equal(glint.has("C:\\Polish\\Quarterly Report.pdf"), true);
});
