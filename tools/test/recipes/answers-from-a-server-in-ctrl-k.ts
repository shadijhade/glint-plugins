import assert from "node:assert/strict";
import { test } from "node:test";
import { startGlint } from "glint/test";
import manifest from "../plugin.json" with { type: "json" };
import plugin from "../main.ts";

const found = { full_name: "ada/one", description: null, html_url: "https://github.com/ada/one" };

test("what GitHub finds leads to its page", async () => {
    const asked: string[] = [];
    const network = (request: Request) => {
        asked.push(request.url);
        return Response.json({ items: [found] });
    };
    const glint = await startGlint({ plugin, manifest, network });
    const [first] = await glint.search("gh a&b");
    assert.equal(first.title, "ada/one");
    assert.deepEqual(asked, ["https://api.github.com/search/repositories?per_page=10&q=a%26b"]);
    await glint.choose(first);
    assert.deepEqual(glint.opened, [found.html_url]);
    assert.deepEqual(await glint.search("a&b"), [], "without the keyword, nobody is asked");
    assert.equal(asked.length, 1);
});
