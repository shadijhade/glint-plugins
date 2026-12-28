// Localization checks across German, Arabic (RTL), and Simplified Chinese.

import assert from "node:assert/strict";
import { test } from "node:test";
import { startGlint } from "glint/test";
import main from "../main.ts";
import manifest from "../plugin.json" with { type: "json" };

test("speaks German with proper singular/plural forms", async () => {
    const glint = await startGlint({
        plugin: main,
        manifest,
        language: "de",
        files: { "C:\\Downloads\\report.pdf": "pdf" },
    });

    const page = await glint.run("tidy", "C:\\Downloads");
    assert.equal(page.title, "Downloads aufräumen");
    assert.ok(page.buttons.includes("1 Änderung anwenden…"));
});

test("speaks Arabic in right-to-left layout", async () => {
    const glint = await startGlint({
        plugin: main,
        manifest,
        language: "ar",
        isRightToLeft: true,
        files: {
            "C:\\Downloads\\a.pdf": "1",
            "C:\\Downloads\\b.pdf": "2",
        },
    });

    const page = await glint.run("tidy", "C:\\Downloads");
    assert.ok(page.tabs.includes("الوصفات"));
    assert.ok(page.tabs.includes("الوكيل"));
});

test("speaks Simplified Chinese cleanly", async () => {
    const glint = await startGlint({
        plugin: main,
        manifest,
        language: "zh-CN",
        files: { "C:\\Downloads\\photo.png": "img" },
    });

    const page = await glint.run("tidy", "C:\\Downloads");
    assert.ok(page.tabs.includes("内置方案"));
    assert.ok(page.buttons.includes("应用 1 项更改…"));
});
