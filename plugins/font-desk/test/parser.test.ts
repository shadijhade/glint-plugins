// Unit tests for binary font parsing (TTF, OTF/CFF, TTC, WOFF 1.0, WOFF2 errors), SVG rendering, and audit/organize logic.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Item } from "glint";
import { parseFontBytes } from "../font/open.ts";
import { auditFonts, buildFontFaceCss, planFontOrganization, stepsForFontMoves } from "../font/organize.ts";
import {
    renderComparisonTileSvg,
    renderGlyphSheetSvg,
    renderPosterSvg,
    renderSpecimenSvg,
    renderThumbnailSvg,
} from "../font/render.ts";
import { classifyLicense } from "../font/tables.ts";
import { makeOtf, makeTtc, makeTtf, makeWoff } from "./make-font.ts";

function fakeItem(path: string, size = 40_000): Item {
    const slash = path.lastIndexOf("\\");
    const name = slash >= 0 ? path.slice(slash + 1) : path;
    const parent = slash >= 0 ? path.slice(0, slash) : "";
    const dot = name.lastIndexOf(".");
    const stem = dot > 0 ? name.slice(0, dot) : name;
    const type = dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
    return {
        path,
        name,
        stem,
        type,
        parent,
        size,
        modified: new Date("2026-12-20T00:00:00Z"),
        isFolder: false,
        isLink: false,
        isHidden: false,
        isOnline: false,
    } as Item;
}

test("parses TTF metadata, simple + composite outlines, variable axes, OpenType features, and scripts", async () => {
    const bytes = makeTtf({
        family: "Aurora Mono",
        subfamily: "Bold Italic",
        weight: 700,
        isItalic: true,
        isMonospace: true,
        foundry: "Aurora Foundry",
        axes: [
            { tag: "wght", name: "Weight", min: 100, def: 400, max: 900 },
            { tag: "wdth", name: "Width", min: 75, def: 100, max: 125 },
        ],
        features: ["liga", "calt", "tnum"],
        includeArabic: true,
        includeCyrillic: true,
    });

    const font = await parseFontBytes(bytes, "AuroraMono.ttf");
    assert.equal(font.meta.family, "Aurora Mono");
    assert.equal(font.meta.subfamily, "Bold Italic");
    assert.equal(font.meta.weight, 700);
    assert.equal(font.meta.isItalic, true);
    assert.equal(font.meta.isMonospace, true);
    assert.equal(font.meta.isVariable, true);
    assert.equal(font.meta.fontClass, "mono");
    assert.equal(font.meta.licenseKind, "ofl");
    assert.equal(font.meta.axes.length, 2);
    assert.equal(font.meta.axes[0].tag, "wght");
    assert.equal(font.meta.axes[0].max, 900);
    assert.deepEqual(font.meta.features, ["calt", "liga", "tnum"]);

    // Scripts detected cleanly
    const scriptIds = new Set(font.meta.scripts.map((s) => s.id));
    assert.ok(scriptIds.has("latin"));
    assert.ok(scriptIds.has("arabic"));
    assert.ok(scriptIds.has("cyrillic"));

    // Simple glyph 'A', quadratic curved 'a', and composite glyph 'Á' (U+00C1) all produce vector outlines
    const outlineA = font.outline(font.glyphId(0x41));
    assert.ok(outlineA && outlineA.ops.length >= 9);
    const outlineSmallA = font.outline(font.glyphId(0x61));
    assert.ok(outlineSmallA && outlineSmallA.ops.some((op) => op.op === "Q"));
    const outlineComposite = font.outline(font.glyphId(0x00c1));
    assert.ok(outlineComposite && outlineComposite.ops.length > outlineA.ops.length);
});

test("parses OpenType CFF (.otf) fonts and emits cubic Bézier paths", async () => {
    const bytes = makeOtf({
        family: "Editorial Serif",
        subfamily: "Regular",
        panoseSerif: 2,
        licenseText: "Licensed under the Apache License, Version 2.0",
        licenseUrl: "",
    });

    const font = await parseFontBytes(bytes, "EditorialSerif.otf");
    assert.equal(font.meta.format, "otf");
    assert.equal(font.meta.outlines, "cff");
    assert.equal(font.meta.family, "Editorial Serif");
    assert.equal(font.meta.fontClass, "serif");
    assert.equal(font.meta.licenseKind, "apache");

    const outlineA = font.outline(font.glyphId(0x41));
    assert.ok(outlineA && outlineA.ops.some((op) => op.op === "C"));
    const svg = new TextDecoder().decode(renderThumbnailSvg(font));
    assert.ok(svg.includes("<svg"));
    assert.ok(svg.includes("C"));
});

test("parses TTC collections and switches between faces cleanly", async () => {
    const ttc = makeTtc([
        makeTtf({ family: "Cambria Test", subfamily: "Regular", weight: 400 }),
        makeTtf({ family: "Cambria Test", subfamily: "Bold", weight: 700 }),
    ]);

    const face0 = await parseFontBytes(ttc, "CambriaTest.ttc", 0);
    const face1 = await parseFontBytes(ttc, "CambriaTest.ttc", 1);
    assert.equal(face0.meta.format, "ttc");
    assert.equal(face0.meta.faceCount, 2);
    assert.equal(face0.meta.subfamily, "Regular");
    assert.equal(face1.meta.subfamily, "Bold");
    assert.equal(face1.meta.weight, 700);
});

test("parses zlib-compressed WOFF 1.0 fonts and renders all SVG specimen views", async () => {
    const ttf = makeTtf({ family: "Web Sans", subfamily: "Medium", weight: 500 });
    const woff = await makeWoff(ttf);
    const font = await parseFontBytes(woff, "WebSans-Medium.woff");

    assert.equal(font.meta.format, "woff");
    assert.equal(font.meta.family, "Web Sans");
    assert.ok(font.meta.uncompressedSize >= woff.byteLength);

    const decode = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
    const thumb = decode(renderThumbnailSvg(font));
    const spec = decode(
        renderSpecimenSvg(font, { text: "Hello Aa 01", size: 44, tracking: 0, waterfall: false, guides: true, dark: true }),
    );
    const fall = decode(
        renderSpecimenSvg(font, { text: "Waterfall", size: 44, tracking: 0, waterfall: true, guides: false, dark: false }),
    );
    const sheet = decode(renderGlyphSheetSvg(font, [0x41, 0x61, 0x67, 0x30], true));
    const tile = decode(renderComparisonTileSvg(font, "Quick brown fox", true));
    const poster = decode(renderPosterSvg(font, "Web Sans", true));

    for (const svg of [thumb, spec, fall, sheet, tile, poster]) {
        assert.ok(svg.startsWith("<svg"));
        assert.ok(svg.includes("</svg>"));
        assert.ok(svg.includes("<path"));
    }
    assert.ok(spec.includes("Cap") && spec.includes("Base"));
    assert.ok(fall.includes("58px") && fall.includes("16px"));
});

test("classifies licenses accurately including Microsoft fonts whose copyright mentions MIT Hebrew layout", () => {
    assert.equal(classifyLicense("SIL Open Font License 1.1", "", "", ""), "ofl");
    assert.equal(classifyLicense("", "https://www.apache.org/licenses/LICENSE-2.0", "", ""), "apache");
    assert.equal(classifyLicense("MIT License", "", "", ""), "mit");
    assert.equal(classifyLicense("GNU General Public License v3", "", "", ""), "gpl");
    assert.equal(
        classifyLicense(
            "Microsoft supplied font. You may use this font to create, display, and print content.",
            "https://www.microsoft.com/typography/fonts/",
            "Copyright Microsoft Corp. Biblical Hebrew is open source software under the MIT License.",
            "",
        ),
        "commercial",
    );
});

test("rejects corrupt, tiny, and truncated font buffers with clear errors", async () => {
    await assert.rejects(() => parseFontBytes(new Uint8Array([1, 2, 3]), "tiny.ttf"), /too small/);
    await assert.rejects(() => parseFontBytes(new Uint8Array(64), "zeros.ttf"), /recognized font header/);

    // Valid WOFF2 magic 'wOF2' with truncated header
    const badWoff2 = new Uint8Array(32);
    badWoff2.set([0x77, 0x4f, 0x46, 0x32], 0);
    await assert.rejects(() => parseFontBytes(badWoff2, "bad.woff2"), /WOFF2 header is incomplete/);
});

test("audits web readiness, licenses, duplicates, builds @font-face CSS, and plans family organization", async () => {
    const aBytes = makeTtf({ family: "Inter", subfamily: "Regular", weight: 400, foundry: "Rasmus" });
    const bBytes = await makeWoff(
        makeTtf({
            family: "Brand Pro",
            subfamily: "Bold",
            weight: 700,
            foundry: "Brand Foundry",
            licenseText: "Commercial license — all rights reserved",
            licenseUrl: "",
        }),
    );
    const aMeta = (await parseFontBytes(aBytes, "inter_raw.ttf")).meta;
    const bMeta = (await parseFontBytes(bBytes, "BrandPro-Bold.woff")).meta;

    const records = [
        { item: fakeItem("C:\\Fonts\\inter_raw.ttf", aBytes.byteLength), meta: aMeta },
        { item: fakeItem("C:\\Fonts\\inter_copy.ttf", aBytes.byteLength), meta: aMeta },
        { item: fakeItem("C:\\Fonts\\BrandPro-Bold.woff", 280_000), meta: bMeta },
    ];

    const findings = auditFonts(records);
    assert.ok(findings.some((f) => f.issue === "No WOFF2 companion"));
    assert.ok(findings.some((f) => f.issue.startsWith("Large web font")));
    assert.ok(findings.some((f) => f.issue === "Commercial license"));
    assert.ok(findings.some((f) => f.issue.startsWith("Duplicate face")));

    const css = buildFontFaceCss(records, "/assets/fonts/");
    assert.ok(css.includes('font-family: "Inter";'));
    assert.ok(css.includes('url("/assets/fonts/inter_raw.ttf") format("truetype")'));

    const moves = planFontOrganization(records, "C:\\Fonts", "family", true);
    assert.equal(moves.length, 3);
    assert.equal(moves[0].folder, "Inter");
    assert.equal(moves[0].toName, "Inter Regular.ttf");
    // Second identical Inter Regular gets collision-safe suffix "(2)"
    assert.equal(moves[1].toName, "Inter Regular (2).ttf");
    assert.equal(moves[2].folder, "Brand Pro");

    const steps = stepsForFontMoves(moves);
    assert.ok(steps.some((s) => "move" in s && s.to === "C:\\Fonts\\Inter"));
    assert.ok(steps.some((s) => "rename" in s && s.to === "Inter Regular.ttf"));
});
