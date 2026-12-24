import assert from "node:assert/strict";
import { test } from "node:test";
import { cleaned } from "../html/clean.ts";
import { readHtml } from "../html/read.ts";
import { treeOf } from "../html/tree.ts";
import { writePlain } from "../text/plain.ts";
import { isQuick, lines, markdown } from "./making.ts";

const read = (html: string) => readHtml(treeOf(html), (source) => source === "cid:logo");

/** What stands on the page for this HTML. The lines of `expected` are those of the Markdown. */
const reads = (html: string, ...expected: readonly string[]): void =>
    assert.equal(markdown(read(html)), expected.join("\n"), html);

test("a mail from Gmail has its paragraphs, its lines and the quotes in it", () => {
    reads(
        `<div dir="ltr">Hi Anna,<div><br></div><div>it is <b>ready</b>. See <a href="https://example.com/a b?x=1&amp;y=2">
        our page</a>.</div><div>Line two</div><br><div class="gmail_quote"><div class="gmail_attr">On Mon, Anna wrote:<br>
        </div><blockquote class="gmail_quote"><div>Old <i>text</i></div><blockquote>deeper</blockquote></blockquote></div>`,
        "Hi Anna\\,",
        "",
        "it is **ready**\\. See [our page](<https://example.com/a%20b?x=1&y=2>)\\.\\",
        "Line two",
        "",
        "On Mon\\, Anna wrote\\:",
        "",
        "> Old *text*",
        ">",
        "> > deeper",
    );
});

test("a mail from Outlook has its lines together, though each of them is a paragraph there", () => {
    reads(
        `<html><head><style>p{}</style><title>x</title></head><body><div class=WordSection1>
        <p class=MsoNormal>Dear all,<o:p></o:p></p><p class=MsoNormal><o:p>&nbsp;</o:p></p>
        <p class=MsoNormal>one<o:p></o:p></p><p class=MsoNormal>two</p><p>three</p></div></body></html>`,
        "Dear all\\,",
        "",
        "one\\",
        "two",
        "",
        "three",
    );
});

test("lists are lists, though hardly anybody closes their items", () => {
    reads(
        "<ul><li>one<li>two<ul><li>deep</ul><li><p>three<p>more</ul><ol start=3><li>c<li>d</ol>",
        ...["- one", "- two", "", "  - deep", "- three", "", "  more", "", "3. c", "4. d"],
    );
});

test("a table with data in it stays a table, without the columns that only make room", () => {
    reads(
        `<table><caption>Sums</caption><tr><th>Item<th width=5><th>Price<tr><td><p class=MsoNormal>Tiles | big</p><td>
        <td>12,00 &euro;<tr><td colspan=2>All<td>12`,
        "Sums",
        "",
        "| **Item** | **Price** |",
        "| --- | --- |",
        "| Tiles \\| big | 12\\,00 € |",
        "| All | 12 |",
    );
    reads("<table><tr><td>Order<td>123<tr><td>Date<td>today</table>", "Order 123\\", "Date today");
});

test("a table that only lays out a newsletter is read as what stands in it", () => {
    reads(
        `<table><tr><td><table><tr><td><a href="https://a.b/1">Home</a></td><td><a href="https://a.b/2">Shop</a></td>
        </tr></table></td></tr><tr><td><h1>Big news</h1></td></tr><tr><td>The text</td></tr></table>`,
        "[Home](<https://a.b/1>)\u2003[Shop](<https://a.b/2>)",
        "",
        "### Big news",
        "",
        "The text",
    );
});

test("what nobody sees in a mail program isn't read", () => {
    const hidden = [
        '<div style="display: none">x</div>',
        '<div style="color:red;MAX-HEIGHT:0px">x</div>',
        "<div hidden>x</div>",
        "<script>x</script>",
        "<style>x{}</style>",
        "<!-- x -->",
        "<!--[if mso]><p>x</p><![endif]-->",
        "<title>x</title>",
        "<object data=x>x</object>",
    ];
    for (const html of hidden) reads(`a${html}b`, "ab");
    reads("<![if !mso]>a<![endif]>", "a");
});

test("pictures of the message stand where they belong, and all others are what they are called", () => {
    reads(
        `a <img src="cid:logo" width=300 alt="Our logo"> b <img src="https://x.y/z.png" alt="Confirm">
        <a href="https://x.y"><img src="https://x.y/z.png" alt="Button"></a> <img src="cid:logo" width="16" alt="tiny">
        <img src="https://x.y/pixel.gif">`,
        ...["a", "", "[picture cid:logo]", "", "b Confirm [Button](<https://x.y/>) tiny"],
    );
    assert.deepEqual(read('<img src=" cid:logo" width=300 alt=" Our logo ">'), [
        { kind: "picture", source: "cid:logo", alt: "Our logo", width: 300 },
    ]);
});

test("what a stranger writes means only itself on the page", () => {
    reads(
        "*a* # b _c_ &lt;script&gt; [d](e) `f` | ~g~ &amp;",
        ...["\\*a\\* \\# b \\_c\\_ \\<script\\> \\[d\\]\\(e\\) \\`f\\` \\| \\~g\\~ \\&"],
    );
    reads("<code>a`b``</code>", "``` a`b`` ```");
    reads("<pre>```    a\n# x    b</pre>", "````", "```    a", "# x    b", "````");
    reads("invoice\u202efdp.exe\u0007", "invoice\\[U\\+202E\\]fdp\\.exe\\[U\\+0007\\]");
});

test("links lead only to pages and to mail addresses", () => {
    reads('<a href=" HTTPS://Example.com/a>b ">x</a>', "[x](<https://example.com/a%3Eb>)");
    reads('<a href="mailto:a@b.c">x</a>', "[x](<mailto:a@b.c>)");
    for (const address of ["javascript:alert(1)", "java\nscript:x", "file:///C:/a.exe", "\\\\server\\a", "/a", ""]) {
        reads(`<a href="${address}">x</a>`, "x");
    }
});

test("bold and italic words are marked where Markdown can take it for that", () => {
    reads("<b>Note:</b>text a<b>b</b>c", "Note\\:text a**b**c");
    reads("<b>x</b><i>y</i> (<b>z</b>)", "**x**y \\(**z**\\)");
    reads("a<b> b </b>c <s><b><i>d</i></b></s>", "a **b** c ~~***d***~~");
    reads('<span style="font-weight:700">a</span> <b style="font-weight:normal">b</b>', "**a** b");
});

test("names and numbers of characters are read as browsers do", () => {
    reads(
        "&eacute;&#233;&#xE9;&copy &hellip; &#128; &amp;amp; &unknown; &hellip x &#0;&#x110000;",
        ...["ééé© … € \\&amp\\; \\&unknown\\; \\&hellip x \ufffd\ufffd"],
    );
    reads('<a href="https://a.b/?x=1&copy=2&lt=3">x</a>', "[x](<https://a.b/?x=1&copy=2&lt=3>)");
});

test("HTML that is broken still says something", () => {
    reads("<<<a <b x <p>hi</q></b></div>", "\\<\\<hi");
    reads('<a href="https://a.b/>x</a> <b>y</b>', "[x](<https://a.b/>) **y**");
    reads("<html><head><meta charset=utf-8><p>text", "text");
    reads("a</table></td>b<td>c", "ab\\", "c");
});

test("HTML that is made to take long takes no longer than any other", async () => {
    const size = 500_000;
    const parts = `< <b> </b> <div> <table><tr><td> <td>x <a|x= <a|' <!-- </ <script> & &a &#9 <br> <li>x <ul><li> |x
        <blockquote>x <b>.</b>a <code>\` <p|style="display: * _`.split(/\s+/);
    for (const part of parts) {
        const html = part.replace("|", " ").repeat(size / part.length);
        await isQuick(part, () => {
            writePlain(read(html));
            markdown(read(html));
            cleaned(treeOf(html), () => undefined);
        });
    }
});

test("as a plain text, HTML has its links in it", () => {
    const html = `<h1>News</h1><p>Hi <a href="https://example.com/offer">our offer</a> <a href="https://x.y/">x.y</a>
        <blockquote><p>a<p>b</blockquote><ol><li>x<li>y<ul><li>z</ul></ol><hr><table><tr><th>A<th>B<th>C<tr><td>1<td>2<td>3
        </table><img src="cid:logo" alt="Our logo">`;
    const expected = [
        "News",
        "",
        "Hi our offer <https://example.com/offer> x.y",
        "",
        "> a",
        ">",
        "> b",
        "",
        "1. x",
        "2. y",
        "",
        "  - z",
        "",
        "-".repeat(40),
        "",
        "A\tB\tC",
        "1\t2\t3",
        "",
        "[Our logo]",
    ];
    assert.equal(writePlain(read(html)), expected.join("\n"));
});

test("a page that is written for the browser has nothing in it that runs or is fetched", () => {
    const html = lines(
        '<html><head><style>@import url(https://x.y/a.css);</style><base href="https://x.y/"></head>',
        '<body bgcolor="#eee" text="red" background="https://x.y/b.png" onload="x()">',
        '<p style="color: blue; background: url(https://x.y/c.png); b\\61 ckground:x" onclick="x()">Hi <script>x()</script>',
        '<a href="javascript:x()">one</a> <a href="https://a.b/" ping="https://x.y/">two</a>',
        '<img src="https://x.y/d.png" alt="far"><img src="cid:logo" alt="Logo &quot;x&quot;" onerror="x()">',
        '<form action="https://x.y/"><input value="x"><button>Send</button></form><iframe src="https://x.y/">x</iframe>',
        '<svg onload="x()"><image href="https://x.y/e.png"/></svg><link rel=stylesheet href="https://x.y/f.css">',
        "<p class=MsoNormal>end &lt;b&gt;</p></body></html>",
    );
    const page = cleaned(treeOf(html), (source) => (source === "cid:logo" ? "data:image/png;base64,AA==" : undefined));
    const expected = [
        '<div bgcolor="#eee" style="color:red;background:#eee">',
        '<p style="color: blue">Hi ',
        '<a>one</a> <a href="https://a.b/">two</a>',
        '<img alt="far"><img alt="Logo &#34;x&#34;" src="data:image/png;base64,AA==">',
        "</p>Send",
        "",
        '<p style="margin:0">end &#60;b&#62;</p></div>',
    ];
    assert.equal(page.trim(), expected.join("\r\n"));
});
