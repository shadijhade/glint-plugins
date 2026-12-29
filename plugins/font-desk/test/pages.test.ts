// End-to-end plugin tests using glint/test: thumbnails, columns, marks, 4-tab preview, compare, posters, audit, organize, Desk, and Ctrl+K search.

import assert from "node:assert/strict";
import { test } from "node:test";
import { startGlint } from "glint/test";
import main from "../main.ts";
import manifest from "../plugin.json" with { type: "json" };
import { makeOtf, makeTtc, makeTtf, makeWoff } from "./make-font.ts";

test("renders vector thumbnails, list columns, and quiet folder marks for fonts", async () => {
    const varMono = makeTtf({
        family: "JetBrains Test",
        subfamily: "Regular",
        weight: 400,
        isMonospace: true,
        axes: [{ tag: "wght", name: "Weight", min: 100, def: 400, max: 800 }],
    });
    const monoStatic = makeTtf({ family: "Consola Test", subfamily: "Regular", weight: 400, isMonospace: true });
    const serifOtf = makeOtf({ family: "Editorial", subfamily: "Bold", weight: 700, panoseSerif: 2 });

    const glint = await startGlint({
        plugin: main,
        manifest,
        files: {
            "C:\\Fonts\\JetBrains.ttf": varMono,
            "C:\\Fonts\\Consola.ttf": monoStatic,
            "C:\\Fonts\\Editorial.otf": serifOtf,
            "C:\\Fonts\\broken.ttf": new Uint8Array([0, 1, 2, 3]),
            "C:\\Docs\\notes.txt": "not a font",
        },
    });

    const thumb = await glint.thumbnail("C:\\Fonts\\JetBrains.ttf");
    assert.ok(thumb && thumb.data && thumb.data.byteLength > 100);
    const svgText = new TextDecoder().decode(thumb.data);
    assert.ok(svgText.includes("<svg") && svgText.includes("<path") && svgText.includes("JetBrains Test"));

    // Corrupt font returns undefined without throwing
    assert.equal(await glint.thumbnail("C:\\Fonts\\broken.ttf"), undefined);

    const cols = await glint.columns("C:\\Fonts\\JetBrains.ttf");
    assert.equal(cols.Family, "JetBrains Test");
    assert.equal(cols.Style, "Regular");
    assert.equal(cols.Weight, 400);
    assert.equal(cols.License, "SIL OFL");
    assert.equal(cols.Variable, true);

    const marks = await glint.marks("C:\\Fonts");
    assert.equal(marks["JetBrains.ttf"]?.text, "VAR");
    assert.equal(marks["Consola.ttf"]?.text, "MONO");
    assert.equal(marks["Editorial.otf"], undefined);

    // Non-font folders stay completely quiet
    assert.deepEqual(await glint.marks("C:\\Docs"), {});
});

test("interactive 4-tab preview supports custom text, waterfall, glyphs inspector, details, TTC switching, and CSS copy", async () => {
    const ttc = makeTtc([
        makeTtf({
            family: "Studio Sans",
            subfamily: "Regular",
            weight: 400,
            axes: [{ tag: "wght", name: "Weight", min: 200, def: 400, max: 900 }],
            features: ["liga", "smcp"],
        }),
        makeTtf({
            family: "Studio Sans",
            subfamily: "Bold",
            weight: 700,
            features: ["liga"],
        }),
    ]);

    const glint = await startGlint({
        plugin: main,
        manifest,
        files: { "C:\\Fonts\\StudioSans.ttc": ttc },
    });

    const page = await glint.preview("Font", "C:\\Fonts\\StudioSans.ttc");
    assert.equal(page.title, "Studio Sans");
    assert.deepEqual(page.tabs, ["Specimen", "Glyphs", "Details", "CSS"]);

    // Switch TTC face from 0 to 1
    assert.ok(page.texts.some((t) => t.includes("Regular")));
    await page.fill("face", 1);
    assert.ok(page.texts.some((t) => t.includes("Bold")));

    // Edit sample text and toggle Waterfall + Light paper
    await page.fill("sample-text", "Glint Typography 2026");
    assert.equal(page.fields["sample-text"], "Glint Typography 2026");
    await page.fill("waterfall", true);
    await page.fill("light-paper", true);

    // Glyphs tab: pagination works (52 Basic Latin letters -> 2 pages of 48) and U+0041 shows metrics
    await page.tab("Glyphs");
    assert.ok(page.texts.some((t) => t.includes("Page 1 of 2")));
    await page.press("Next");
    assert.ok(page.texts.some((t) => t.includes("Page 2 of 2")));
    await page.fill("glyph-query", "U+0041");
    assert.equal(page.facts.Unicode.code, "U+0041");
    assert.equal(page.facts["Glyph ID"], 2);

    // Details tab: shows variable axes and OpenType features
    await page.tab("Details");
    assert.equal(page.facts.Family, "Studio Sans");
    assert.ok(page.list("features-table").rows.length >= 1);

    // CSS tab: copies @font-face CSS to clipboard
    await page.tab("CSS");
    await page.press("Copy @font-face");
    assert.equal(glint.copied.length, 1);
    assert.ok(glint.copied[0].includes("@font-face"));
    assert.ok(glint.copied[0].includes("Studio Sans"));
});

test("Compare fonts filters visually, copies CSS, and exports PNG/SVG posters", async () => {
    const mono = makeTtf({
        family: "Code Mono",
        subfamily: "Regular",
        isMonospace: true,
        axes: [{ tag: "wght", name: "Weight", min: 300, def: 400, max: 700 }],
    });
    const serif = await makeWoff(
        makeTtf({
            family: "Book Serif",
            subfamily: "Regular",
            panoseSerif: 2,
            licenseText: "Commercial license",
            licenseUrl: "",
        }),
    );

    const glint = await startGlint({
        plugin: main,
        manifest,
        files: {
            "C:\\Fonts\\CodeMono.ttf": mono,
            "C:\\Fonts\\BookSerif.woff": serif,
        },
    });

    const page = await glint.run("Compare fonts…", "C:\\Fonts");
    assert.equal(page.tiles.length, 2);

    await page.fill("compare-phrase", "Sharp Vector Type");
    await page.fill("compare-var", true);
    assert.equal(page.tiles.length, 1);
    assert.ok(page.tiles[0].title?.includes("Code Mono"));

    await page.fill("compare-var", false);
    await page.fill("compare-license", "commercial");
    assert.equal(page.tiles.length, 1);
    assert.ok(page.tiles[0].title?.includes("Book Serif"));

    await page.fill("compare-license", "any");
    await page.press("Copy CSS for 2 fonts");
    assert.equal(glint.copied.length, 1);
    assert.ok(glint.copied[0].includes("Code Mono") && glint.copied[0].includes("Book Serif"));

    // Export SVG specimen poster from tile context menu
    await page.choose("Save specimen poster (SVG)", 0);
    assert.ok(glint.paths.some((p) => p.endsWith(" specimen.svg")));

    // Standalone Specimen Poster command saves SVG poster cleanly
    const posterPage = await glint.run("Font specimen poster…", "C:\\Fonts\\CodeMono.ttf");
    await posterPage.fill("poster-headline", "Display Test");
    await posterPage.fill("poster-fmt", "svg");
    await posterPage.press("Save poster");
    assert.equal(glint.has("C:\\Fonts\\CodeMono specimen.svg"), true);
    assert.ok(glint.text("C:\\Fonts\\CodeMono specimen.svg").includes("<svg"));
});

test("Audit & CSS sheet writes fonts.css and Organize fonts moves + renames in one undoable plan", async () => {
    const inter = makeTtf({ family: "Inter", subfamily: "Medium", weight: 500, foundry: "Rasmus" });
    const mono = makeTtf({ family: "JetBrains Mono", subfamily: "Regular", weight: 400, isMonospace: true });

    const glint = await startGlint({
        plugin: main,
        manifest,
        files: {
            "C:\\Fonts\\raw_inter.ttf": inter,
            "C:\\Fonts\\jb_mono.ttf": mono,
        },
    });

    const audit = await glint.run("Audit & CSS sheet…", "C:\\Fonts");
    assert.equal(audit.facts.Fonts, 2);
    assert.equal(audit.facts.Families, 2);
    await audit.tab("@font-face CSS");
    await audit.fill("css-prefix", "/static/fonts/");
    await audit.press("Save fonts.css");
    assert.equal(glint.has("C:\\Fonts\\fonts.css"), true);
    assert.ok(glint.text("C:\\Fonts\\fonts.css").includes('url("/static/fonts/raw_inter.ttf")'));
    await audit.close();

    const org = await glint.run("Organize fonts…", "C:\\Fonts");
    await org.fill("org-rename", true);
    await org.press("Apply 2 changes…");
    assert.equal(glint.plans.length, 1);
    assert.equal(glint.has("C:\\Fonts\\Inter\\Inter Medium.ttf"), true);
    assert.equal(glint.has("C:\\Fonts\\JetBrains Mono\\JetBrains Mono Regular.ttf"), true);
});

test("Sidebar Font Desk supports pinning folders, Drop-to-Compare, and Ctrl+K font search", async () => {
    const fontA = makeTtf({ family: "Outfit", subfamily: "SemiBold", weight: 600 });
    const fontB = makeTtf({ family: "Fira Code", subfamily: "Regular", isMonospace: true });

    const glint = await startGlint({
        plugin: main,
        manifest,
        files: {
            "C:\\Library\\Outfit.ttf": fontA,
            "C:\\Downloads\\FiraCode.ttf": fontB,
        },
        picks: ["C:\\Library"],
    });

    const desk = await glint.place("Font Desk");
    await desk.press("Add font folder…");
    assert.equal(desk.tiles.length, 1);
    assert.ok(desk.tiles[0].title?.includes("Outfit"));

    // Drop a font from Downloads directly onto Font Desk to compare it immediately
    await desk.drop("C:\\Downloads\\FiraCode.ttf");
    assert.equal(desk.tiles.length, 1);
    assert.ok(desk.tiles[0].title?.includes("Fira Code"));
    await desk.press("Back");
    assert.ok(desk.tiles[0].title?.includes("Outfit"));

    // Ctrl+K `font` search finds pinned fonts
    const found = await glint.search("font outfit");
    assert.ok(found.some((f) => f.title === "Outfit — SemiBold" && f.open === "C:\\Library\\Outfit.ttf"));
    await glint.choose(found[0]);
    assert.ok(glint.opened.includes("C:\\Library\\Outfit.ttf"));

    // Remove folder from Folders tab
    await desk.tab("Folders (1)");
    await desk.list("desk-folders").choose("Remove folder", 0);
    assert.ok(desk.tabs.includes("Folders (0)"));
});
