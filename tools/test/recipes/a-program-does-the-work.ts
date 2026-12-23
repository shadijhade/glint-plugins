import assert from "node:assert/strict";
import { test } from "node:test";
import { startGlint, type Started } from "glint/test";
import manifest from "../plugin.json" with { type: "json" };
import plugin from "../main.ts";

const files = { "C:\\a.md": "# Hello" };

test("the document is what the program wrote", async () => {
    const pandoc = ([from, , to]: string[], { read, write }: Started) => {
        write(to, new TextDecoder().decode(read(from)).replace("# ", "Title: "));
    };
    const glint = await startGlint({ plugin, manifest, files, programs: { pandoc } });
    await glint.run("Turn into a Word document", "C:\\a.md");
    assert.equal(glint.text("C:\\a.docx"), "Title: Hello");
});

test("it is said when the program isn't there", async () => {
    const glint = await startGlint({ plugin, manifest, files });
    await assert.rejects(glint.run("Turn into a Word document", "C:\\a.md"), /Pandoc isn't on this PC/);
});
