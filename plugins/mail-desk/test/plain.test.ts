import assert from "node:assert/strict";
import { test } from "node:test";
import { linkTo, misleadingIn, withLinks } from "../text/links.ts";
import { piecesOf } from "../text/markdown.ts";
import { readPlain, writePlain } from "../text/plain.ts";
import { finder } from "../text/search.ts";
import { isQuick, markdown } from "./making.ts";

const read = (text: string): string => markdown(readPlain(text));

test("lines that only a program broke are joined, so that a narrow pane has no short ones among them", () => {
    const text = [
        "this is a text that a program broke at a width of about seventy",
        "characters so that its lines are joined again when somebody looks at it",
        "in a narrow pane",
        "",
        "Yours",
        "Per",
    ];
    assert.equal(read(text.join("\r\n")), `${text.slice(0, 3).join(" ")}\n\nYours\\\nPer`);
});

test("lines that somebody broke stay as they are, and so do the points of a list", () => {
    assert.equal(read("Main Street 1\nBerlin\nGermany"), "Main Street 1\\\nBerlin\\\nGermany");
    const points = ["- the first point has so many words in it that nothing more has any room", "- the second one"];
    assert.equal(read(points.join("\n")), points.map((point) => `\\${point}`).join("\\\n"));
});

test("a table that somebody made of spaces keeps them", () => {
    const table = "Item          Qty     Price\nTiles         3       12.00";
    assert.equal(read(`${table}\n\nBye`), `\`\`\`\n${table}\n\`\`\`\n\nBye`);
});

test("quotes in quotes and the signature are told apart from the text", () => {
    assert.equal(read("Yes\n> Really?\n>> Offer\n> \n-- \nPer"), "Yes\n\n> Really\\?\n>\n> > Offer\n\n---\n\nPer");
});

test("the addresses in a text are links, without what ends the sentence", () => {
    const linked = (text: string) => withLinks(text).map(({ text, link }) => (link ? [text] : text));
    assert.deepEqual(linked("See https://a.b/c?d=1, (http://a.b/c(d)) or https://a.b."), [
        "See ",
        ["https://a.b/c?d=1"],
        ", (",
        ["http://a.b/c(d)"],
        ") or ",
        ["https://a.b"],
        ".",
    ]);
    assert.deepEqual(linked("https://"), ["https://"]);
    assert.equal(linkTo("https://a.b/\\c\\"), "https://a.b//c/");
    assert.equal(linkTo("https://a.b/?c\\d"), "https://a.b/?c%5Cd");
});

test("a link that shows another server than it leads to is found", () => {
    const leads = (text: string, link: string) =>
        misleadingIn([{ text, link }]).map(({ shown, leadsTo }) => `${shown} > ${leadsTo}`);
    assert.deepEqual(leads("https://bank.example.com/login", "https://evil.example.org/"), [
        "bank.example.com > evil.example.org",
    ]);
    assert.deepEqual(leads("www.bank.com", "http://192.0.2.1/bank.com"), ["bank.com > 192.0.2.1"]);
    assert.deepEqual(leads("bank.co.uk", "https://evil.co.uk"), ["bank.co.uk > evil.co.uk"]);
    assert.deepEqual(leads("anna@example.com", "mailto:per@example.org"), ["example.com > example.org"]);
    assert.deepEqual(leads("b\u0430nk.com", "https://bank.com"), ["xn--bnk-6cd.com > bank.com"]);
    const honest = [
        ["Example.com", "https://www.example.com/a"],
        ["https://a.example.co.uk/x", "https://b.example.co.uk/y"],
        ["our offer", "https://elsewhere.example.org"],
        ["readme.md", "https://example.org/readme.md"],
        ["3.5", "https://example.org"],
        ["anna@example.com", "mailto:anna@example.com?subject=a@b.org"],
    ];
    for (const [text, link] of honest) assert.deepEqual(leads(text, link), [], text);
});

test("a long text comes in pieces that a page can hold, and each of them is Markdown by itself", () => {
    const pieces = piecesOf(readPlain("Words that go on, é.\n\n".repeat(5_000)));
    assert.ok(pieces.length > 7);
    for (const piece of pieces) {
        assert.ok(typeof piece === "string" && new TextEncoder().encode(piece).length <= 14_000);
        assert.match(piece, /^Words.*é\\\.$/s);
    }
});

test("texts that are made to take long take no longer than any other", async () => {
    const parts = [
        ">",
        ">\n",
        "> a\nb\n",
        " ",
        ".",
        "a b\n",
        "word ",
        "http://",
        "(",
        "-- \n",
        "a    b\n",
        "begin 644 x\n",
    ];
    for (const part of parts) {
        const text = `http://a${part.repeat(1_000_000 / part.length)}x`;
        await isQuick(part, () => {
            const blocks = readPlain(text);
            markdown(blocks);
            writePlain(blocks);
        });
    }
});

test("a search finds what has all of the words, whatever they mean elsewhere", () => {
    const texts = ["Anna Berg", "Offer (roof) 100%"];
    for (const words of ["", "  ", "berg OFFER", "(roof)", "100%", "anna 100"]) {
        assert.ok(finder(words)(...texts), words);
    }
    for (const words of ["berg lind", ".", "a.*b", "[a]"]) assert.ok(!finder(words)(...texts), words);
    assert.ok(finder("ПРИВЕТ")("привет"));
    assert.ok(!finder("x".repeat(100_000))(...texts));
});
