// Localization checks across German, Arabic (RTL), and Simplified Chinese.

import assert from "node:assert/strict";
import { test } from "node:test";
import { startGlint } from "glint/test";
import main from "../main.ts";
import manifest from "../plugin.json" with { type: "json" };
import { makeTtf } from "./make-font.ts";

test("speaks German with singular/plural forms", async () => {
    const glint = await startGlint({
        plugin: main,
        manifest,
        language: "de",
        files: { "C:\\Fonts\\Inter.ttf": makeTtf({ family: "Inter" }) },
    });

    const page = await glint.preview("Font", "C:\\Fonts\\Inter.ttf");
    assert.deepEqual(page.tabs, ["Schriftprobe", "Glyphen", "Details", "CSS"]);

    const audit = await glint.run("Audit & CSS sheet…", "C:\\Fonts");
    assert.equal(audit.title, "Schriftprüfung (1 Schrift)");
});

test("speaks Arabic in right-to-left layout", async () => {
    const glint = await startGlint({
        plugin: main,
        manifest,
        language: "ar",
        isRightToLeft: true,
        files: {
            "C:\\Fonts\\A.ttf": makeTtf({ family: "Alexandria", includeArabic: true }),
            "C:\\Fonts\\B.ttf": makeTtf({ family: "Readex", includeArabic: true }),
        },
    });

    const cmp = await glint.run("Compare fonts…", "C:\\Fonts");
    assert.equal(cmp.title, "مقارنة خطين (2)");
});

test("speaks Simplified Chinese cleanly", async () => {
    const glint = await startGlint({
        plugin: main,
        manifest,
        language: "zh-CN",
        files: { "C:\\Fonts\\Inter.ttf": makeTtf({ family: "Inter" }) },
    });

    const page = await glint.preview("Font", "C:\\Fonts\\Inter.ttf");
    assert.deepEqual(page.tabs, ["字样", "字形", "详情", "CSS"]);

    const org = await glint.run("Organize fonts…", "C:\\Fonts");
    assert.equal(org.title, "整理字体");
});
