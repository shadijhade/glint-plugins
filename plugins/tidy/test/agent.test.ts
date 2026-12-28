// Tests for the sandboxed Agent tab: list_files, peek_file (image/PDF/text/online-only), propose validation, goesOn, and apply.

import assert from "node:assert/strict";
import { test } from "node:test";
import { startGlint } from "glint/test";
import main from "../main.ts";
import manifest from "../plugin.json" with { type: "json" };

test("agent peeks at images, PDFs, text, skips online-only files, enforces safety, and applies proposals", async () => {
    const peekResults: { name: string; text: string; pictures: number }[] = [];
    let validationReply = "";

    const glint = await startGlint({
        plugin: main,
        manifest,
        files: {
            "C:\\Inbox\\IMG_4812.png": { width: 1200, height: 900 },
            "C:\\Inbox\\scan_0042.pdf": { width: 800, height: 1100, pages: 2 },
            "C:\\Inbox\\note.txt": "Project Atlas Q4 roadmap summary",
            "C:\\Inbox\\cloud.png": { width: 800, height: 600, isOnline: true },
        },
        agents: {
            claude: {
                name: "Claude Code",
                async *does(wish, { call, goesOn }) {
                    if (!goesOn) {
                        const listed = await call("list_files", { page: 1 });
                        assert.match(listed.text, /IMG_4812\.png/);
                        assert.match(listed.text, /online-only/);

                        // Inspect visual, PDF, text, and cloud-only files.
                        const img = await call("peek_file", { number: 1 });
                        peekResults.push({ name: "img", text: img.text, pictures: img.pictures.length });
                        const pdf = await call("peek_file", { number: 2 });
                        peekResults.push({ name: "pdf", text: pdf.text, pictures: pdf.pictures.length });
                        const txt = await call("peek_file", { number: 3 });
                        peekResults.push({ name: "txt", text: txt.text, pictures: txt.pictures.length });
                        const cloud = await call("peek_file", { number: 4 });
                        peekResults.push({ name: "cloud", text: cloud.text, pictures: cloud.pictures.length });

                        // Mix valid proposals with unsafe ones to verify safety guardrails.
                        const reply = await call("propose", {
                            changes: [
                                {
                                    number: 1,
                                    action: "both",
                                    folder: "Design",
                                    name: "Product Hero Shot",
                                    reason: "Hero banner image",
                                },
                                {
                                    number: 2,
                                    action: "both",
                                    folder: "Finance\\2026",
                                    name: "2026-12 Acme Invoice.pdf",
                                    reason: "Scanned invoice",
                                },
                                {
                                    number: 3,
                                    action: "rename",
                                    name: "evil.exe",
                                    reason: "Unsafe extension change",
                                },
                                {
                                    number: 4,
                                    action: "move",
                                    folder: "..\\Escape",
                                    reason: "Path traversal attempt",
                                },
                            ],
                        });
                        validationReply = reply.text;
                        yield { says: "Proposed clean folders and names." };
                        return "Staged 2 safe changes.";
                    }

                    // Follow-up turn refines the Finance folder name.
                    assert.match(wish, /Accounting/);
                    await call("propose", {
                        changes: [
                            {
                                number: 2,
                                action: "both",
                                folder: "Accounting\\2026",
                                name: "2026-12 Acme Invoice.pdf",
                                reason: "Moved to Accounting as requested",
                            },
                        ],
                    });
                    return "Updated to Accounting\\2026.";
                },
            },
        },
    });

    const page = await glint.run("Tidy up…", "C:\\Inbox");
    await page.tab("Agent");
    await page.fill("agent-wish", "Name and sort these files cleanly");
    await page.press("Ask Claude Code");

    // Verify peeking behavior.
    assert.equal(peekResults.find((p) => p.name === "img")?.pictures, 1);
    assert.equal(peekResults.find((p) => p.name === "pdf")?.pictures, 1);
    assert.match(peekResults.find((p) => p.name === "txt")?.text ?? "", /Project Atlas/);
    assert.equal(peekResults.find((p) => p.name === "cloud")?.pictures, 0);
    assert.match(peekResults.find((p) => p.name === "cloud")?.text ?? "", /online-only/);

    // Verify unsafe agent proposals were rejected while safe ones staged.
    assert.match(validationReply, /Accepted 2 proposal/);
    assert.match(validationReply, /Rejected 2/);
    assert.ok(page.buttons.includes("Apply 2 changes…"));

    // Multi-turn follow-up uses goesOn and updates the folder.
    await page.fill("agent-wish", "Put invoices in Accounting instead");
    await page.press("Ask Claude Code");
    assert.ok(glint.agents.asked[1].goesOn !== undefined);

    await page.press("Apply 2 changes…");
    assert.equal(glint.has("C:\\Inbox\\Design\\Product Hero Shot.png"), true);
    assert.equal(glint.has("C:\\Inbox\\Accounting\\2026\\2026-12 Acme Invoice.pdf"), true);
    // Rejected unsafe proposals never touched disk.
    assert.equal(glint.has("C:\\Inbox\\note.txt"), true);
    assert.equal(glint.has("C:\\Inbox\\cloud.png"), true);
});

test("Agent tab shows a helpful note when no local agent is installed", async () => {
    const glint = await startGlint({
        plugin: main,
        manifest,
        files: { "C:\\Box\\a.txt": "hello" },
    });

    const page = await glint.run("Tidy up…", "C:\\Box");
    await page.tab("Agent");
    assert.ok(page.texts.some((t) => t.includes("Claude Code")));
});
