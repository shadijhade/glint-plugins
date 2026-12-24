import assert from "node:assert/strict";
import { test } from "node:test";
import { startGlint } from "glint/test";
import manifest from "../plugin.json" with { type: "json" };
import plugin from "../main.ts";

const files = { "C:\\IMG_1.JPG": { width: 4000, height: 3000 }, "C:\\IMG_2.png": { width: 800, height: 600 } };
const run = (glint: Awaited<ReturnType<typeof startGlint>>) =>
    glint.run("Names by your agent…", "C:\\IMG_1.JPG", "C:\\IMG_2.png");

test("the agent sees each picture, and they have its names once the person agrees", async () => {
    const seen: string[] = [];
    const claude = {
        name: "Claude Code",
        async *does(_: string, { call }: any) {
            for (const [number, name] of [
                [1, "Boats at night"],
                [2, "Red door"],
            ]) {
                const { text, pictures } = await call("look", { number });
                seen.push(`${text}: ${pictures.length}`);
                await call("name", { number, name });
            }
            yield { says: "They have names." };
        },
    };
    const glint = await startGlint({ plugin, manifest, files, agents: { claude } });
    const page = await run(glint);
    assert.deepEqual(page.buttons, ["Ask Claude Code", "Rename…"]);
    await page.press("Ask Claude Code");
    assert.deepEqual(seen, ["IMG_1.JPG: 1", "IMG_2.png: 1"]);
    assert.deepEqual(
        page.tiles.map(({ title }) => title),
        ["Boats at night", "Red door"],
    );
    await page.press("Rename…");
    assert.deepEqual(glint.paths.toSorted(), ["C:\\Boats at night.jpg", "C:\\Red door.png"]);
    assert.equal(page.isOpen, false);
});

test("what can't be a name comes back to the agent", async () => {
    const glint = await startGlint({ plugin, manifest, files });
    const page = await run(glint);
    await assert.rejects(glint.agents.call("name", { number: 1, name: "Harbor: at night?" }), /doesn't fit/);
    await assert.rejects(glint.agents.call("look", { number: 3 }), /3 is more than 2/);
    assert.deepEqual(page.buttons, ["Rename…"]);
    await assert.rejects(page.press("Rename…"));
});
