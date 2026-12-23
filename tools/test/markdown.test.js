// How a README.md is read for the page on the web.

import assert from "node:assert/strict";
import { test } from "node:test";
import { markup } from "../lib/html.js";
import { htmlOf } from "../lib/markdown.js";

const read = (markdown) => String(markup`${htmlOf(markdown, "https://example.com/plugin")}`);

test("paragraphs, headings, quotes and lines", () => {
    assert.equal(read("One\ntwo\n\nthree  \nfour"), "<p>One\ntwo</p><p>three<br>four</p>");
    assert.equal(read("# A\n## B ##\n### C\n#### D\n#E"), "<h2>A</h2><h2>B</h2><h3>C</h3><h4>D</h4><p>#E</p>");
    assert.equal(read("> One\n> two\n\n> [!NOTE]\n> Three"), quotes("One\ntwo") + quotes("Three"));
    assert.equal(read("a\n\n---\n\n* * *"), "<p>a</p><hr><hr>");
});

const quotes = (text) => `<blockquote><p>${text}</p></blockquote>`;

test("lists, close and loose, in one another and with numbers", () => {
    assert.equal(read("- a\n- b\n  goes on\n\nc"), "<ul><li>a</li><li>b\ngoes on</li></ul><p>c</p>");
    assert.equal(read("- a\n\n- b"), "<ul><li><p>a</p></li><li><p>b</p></li></ul>");
    assert.equal(read("1. a\n   - b\n   - c\n2. d"), "<ol><li>a<ul><li>b</li><li>c</li></ul></li><li>d</li></ol>");
    assert.equal(read("3) a\n4) b"), '<ol start="3"><li>a</li><li>b</li></ol>');
    assert.equal(read("- a\n\n  more\n- b"), "<ul><li><p>a</p><p>more</p></li><li><p>b</p></li></ul>");
    assert.equal(read("- a\n1. b"), "<ul><li>a</li></ul><ol><li>b</li></ol>");
    assert.equal(read("Then:\n- a"), "<p>Then:</p><ul><li>a</li></ul>");
});

test("code is shown as it is", () => {
    assert.equal(read("```ts\nconst a = 1 < 2;\n\n# no\n```\nb"), codes("const a = 1 &#60; 2;\n\n# no") + "<p>b</p>");
    assert.equal(read("~~~\n```\n~~~"), codes("```"));
    assert.equal(read("```\nnever closed"), codes("never closed"));
    assert.equal(read("`a *b* <c>` and `` ` ``"), "<p><code>a *b* &#60;c&#62;</code> and <code>`</code></p>");
});

const codes = (text) => `<pre><code>${text}</code></pre>`;

test("tables", () => {
    const table = read("| A | B |\n| --- | :-: |\n| `a|b` | 1 |\n| c \\| d |");
    const rows = "<tr><td>`a</td><td>b`</td></tr><tr><td>c | d</td><td></td></tr>";
    const head = '<thead><tr><th scope="col">A</th><th scope="col">B</th></tr></thead>';
    assert.equal(table, `<table>${head}<tbody>${rows}</tbody></table>`);
    assert.equal(read("a | b\nc"), "<p>a | b\nc</p>");
});

test("what stands within a line", () => {
    assert.equal(read("**a _b_** *c* __d__"), "<p><strong>a <em>b</em></strong> <em>c</em> <strong>d</strong></p>");
    assert.equal(read("snake_case_name 2 * 3 * 4 \\*a\\*"), "<p>snake_case_name 2 * 3 * 4 *a*</p>");
    assert.equal(read("![a picture](a.png)b"), "<p>b</p>");
});

test("links lead to the web, to a mail or to the plugin's own files, and nowhere else", () => {
    const link = (to, text) => `<a href="${to}">${text}</a>`;
    assert.equal(read("[a **b**](https://a.b/c)"), `<p>${link("https://a.b/c", "a <strong>b</strong>")}</p>`);
    assert.equal(read("<mailto:a@b.c>"), `<p>${link("mailto:a@b.c", "a@b.c")}</p>`);
    assert.equal(read("See https://a.b/c."), `<p>See ${link("https://a.b/c", "https://a.b/c")}.</p>`);
    assert.equal(read("[a](docs/a.md#b)"), `<p>${link("https://example.com/plugin/docs/a.md#b", "a")}</p>`);
    assert.equal(read("[a](https://a.b/c_(d))"), `<p>${link("https://a.b/c_(d)", "a")}</p>`);
    assert.equal(read("[https://a.b](https://c.d)"), `<p>${link("https://c.d", "https://a.b")}</p>`);
    for (const to of ["javascript:alert(1)", "data:text/html,a", "//a.b", "../a", "a/../../b", "/a", "#a"]) {
        assert.equal(read(`[a](${to})`), "<p>a</p>", to);
    }
});

test("nothing that somebody can write takes long or gets HTML through", () => {
    const long = [
        "*".repeat(20_000),
        "[".repeat(20_000),
        "`a".repeat(10_000),
        "> ".repeat(10_000),
        `${"- ".repeat(5_000)}a`,
        "_a ".repeat(10_000),
        "|".repeat(10_000),
        "a  \n".repeat(8_000),
        "<b>".repeat(10_000),
    ];
    for (const text of long) {
        const began = performance.now();
        const page = read(text);
        assert.ok(performance.now() - began < 5_000, text.slice(0, 20));
        assert.ok(!page.includes("<b>"));
    }
});
