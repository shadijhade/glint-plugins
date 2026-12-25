import assert from "node:assert/strict";
import { test } from "node:test";
import { bytesOf } from "../bytes/bytes.ts";
import { desk, file, lines, mail, part, PICTURE, SENT, several } from "./making.ts";
import { ENCRYPTED_BY_NET, MESSAGE_BY_WINDOWS, SIGNED_BY_NET } from "./others.ts";

const PATH = "C:\\Mail\\offer.eml";

/** The page beside the files for a message. */
async function show(message: string) {
    const glint = await desk({ [PATH]: message });
    return { glint, page: await glint.preview("Message", PATH) };
}

test("the page of a message has who wrote it to whom and when, what it says, and what is attached", async () => {
    const content = several("mixed", part("text/html", "<p>Hello <b>Ben</b></p>"), file("plan.pdf", "12345"));
    const { page } = await show(mail({ Cc: "carla@example.net", Date: "Wed, 23 Dec 2026 08:01:12 -0110" }, content));
    assert.equal(page.title, "Offer for the roof");
    assert.deepEqual(page.facts, {
        From: "Anna Berg <anna@example.com>",
        To: "Ben",
        Copies: "carla@example.net",
        Sent: { date: SENT },
        "Sender's time": "Dec 23, 2026 8:01 AM (UTC−1:10)",
    });
    assert.deepEqual(page.texts, ["Hello **Ben**"]);
    assert.deepEqual(page.rows, [["plan.pdf", 5]]);
    assert.deepEqual(page.buttons, ["Source", "Save 1 file"]);
});

test("the time on the sender's clock is only there if it isn't the one on the person's", async () => {
    // "Wed Dec 23 2026 10:11:12 GMT+0100" where the test runs in Berlin.
    const { page } = await show(mail({ Date: String(new Date(SENT)) }));
    assert.deepEqual([page.facts.Sent, page.facts["Sender's time"]], [{ date: SENT }, undefined]);
});

test("many people are shown when somebody asks for all of them", async () => {
    const to = Array.from({ length: 40 }, (_, at) => `Guest ${at} <guest${at}@example.org>`).join(", ");
    const { page } = await show(mail({ To: to }));
    assert.equal(page.facts.To, "Guest 0, Guest 1, Guest 2 and 37 more");
    await page.press("Show all 40 people");
    const { rows } = page.list("people");
    assert.equal(rows.length, 41);
    assert.deepEqual(rows[0], ["Anna Berg", "anna@example.com", "From"]);
    assert.deepEqual(rows[40], ["Guest 39", "guest39@example.org", "To"]);
    await page.press("Show fewer");
    assert.throws(() => page.list("people"));
});

test("the head of a message can be read as it came", async () => {
    const { page } = await show(mail({ Received: "from a.example\r\n by b.example" }));
    await page.press("Source");
    assert.match(
        page.texts[0],
        /^```\nFrom: Anna Berg <anna@example\.com>\r\n[^]*Received: from a\.example\r\n by b\./,
    );
    await page.press("Message");
    assert.deepEqual(page.texts, ["Hello"]);
});

test("a message, a contact and an event that are attached open on the same page, with a way back", async () => {
    const forwarded = part("message/rfc822", mail({ Subject: "Older" }, part("text/plain", "Inside")));
    const contact = lines("BEGIN:VCARD", "FN:Carla", "END:VCARD");
    const event = lines("BEGIN:VCALENDAR", "BEGIN:VEVENT", "SUMMARY:Meeting", "END:VEVENT", "END:VCALENDAR");
    const parts = [forwarded, file("carla.vcf", contact), file("meeting.ics", event)];
    const { glint, page } = await show(mail({}, several("mixed", part("text/plain", "Hello"), ...parts)));
    assert.deepEqual(
        page.rows.map(([name]) => name),
        ["Older.eml", "carla.vcf", "meeting.ics"],
    );
    for (const [at, title] of ["Older", "Carla", "Meeting"].entries()) {
        await page.open(at);
        assert.equal(page.title, title);
        await page.press("Back");
        assert.equal(page.title, "Offer for the roof");
    }
    assert.deepEqual(glint.opened, []);
});

test("a message that is attached to another one is never shown as confirmed", async () => {
    const results = (result: string) => ({
        "Authentication-Results": `mx.a.b; dmarc=${result} header.from=example.com`,
    });
    const attached = ["pass", "fail"].map((result) => part("message/rfc822", mail(results(result))));
    const { page } = await show(mail(results("pass"), several("mixed", part("text/plain", "Hello"), ...attached)));
    assert.equal(page.facts.Checked, "mx.a.b confirmed that it comes from example.com");
    await page.open(0);
    assert.deepEqual([page.facts.Checked, page.texts], [undefined, ["Hello"]]);
    await page.press("Back");
    await page.open(1);
    assert.equal(page.texts[0], "mx.a.b could not confirm that it comes from example.com");
});

test("an attachment opens in the program for it, from a folder that is gone again later", async () => {
    const { glint, page } = await show(mail({}, several("mixed", file("plan.pdf", "12345"))));
    await page.open(0);
    const [opened] = glint.opened;
    assert.match(opened, /\\plan\.pdf$/);
    assert.ok(!opened.startsWith("C:\\Mail\\"));
    assert.equal(glint.text(opened), "12345");
});

test("what is ticked is saved beside the message, with its time and never over another file", async () => {
    const files = ["plan.pdf", "../../evil.txt", "logo.gif"].map((name) => file(name, name));
    const glint = await desk({ [PATH]: mail({}, several("mixed", ...files)), "C:\\Mail\\plan.pdf": "old" });
    const page = await glint.preview("Message", PATH);
    assert.deepEqual(page.ticked, { files: [0, 1, 2] });
    await page.untick(2);
    await page.press("Save 2 files");
    assert.deepEqual(glint.paths, [PATH, "C:\\Mail\\plan.pdf", "C:\\Mail\\plan (2).pdf", "C:\\Mail\\..-..-evil.txt"]);
    assert.deepEqual([glint.text("C:\\Mail\\plan.pdf"), glint.text("C:\\Mail\\plan (2).pdf")], ["old", "plan.pdf"]);
    assert.equal(glint.item("C:\\Mail\\..-..-evil.txt").modified?.getTime(), SENT);
    assert.deepEqual(page.notices, ["2 files are saved beside “offer.eml”"]);
});

test("one attachment can be saved alone, whatever is ticked", async () => {
    const files = ["plan.pdf", "logo.gif"].map((name) => file(name, name));
    const { glint, page } = await show(mail({}, several("mixed", ...files)));
    await page.choose("Save 1 file", 1);
    assert.deepEqual(glint.paths, [PATH, "C:\\Mail\\logo.gif"]);
    await page.choose("Open", 0);
    assert.match(glint.opened.join(), /\\plan\.pdf$/);
});

test("a program isn't ticked by itself, and where it can't be saved, the others are", async () => {
    const { glint, page } = await show(mail({}, several("mixed", file("setup.exe", "MZ"), file("plan.pdf", "12345"))));
    assert.equal(page.texts[0], "“setup.exe” is a program. Open it only if you know what it does");
    assert.deepEqual(page.list("files").ticked, [1]);
    assert.deepEqual([page.menu(0), page.menu(1)], [[], ["Open", "Save 1 file"]]);
    await page.tick(0);
    await page.press("Save 2 files");
    assert.deepEqual(page.notices, ["1 file is saved beside “offer.eml”"]);
    assert.ok(glint.has("C:\\Mail\\plan.pdf"));
    assert.deepEqual(page.list("table").rows, [["setup.exe", "Glint lets no plugin write files of this type"]]);
});

test("pictures stand where they belong in the text, and those on the web are only counted", async () => {
    const html = lines(
        '<p>One</p><img src="cid:logo@example" width="50" alt="Our logo">',
        '<p>Two</p><img src="https://example.com/seen?by=ben">',
        `<p>Three</p><img src="data:image/gif;base64,${PICTURE.toBase64()}">`,
    );
    const content = several(
        "mixed",
        several("related", part("text/html", html), file("logo.gif", PICTURE, "image/gif", "logo@example")),
        file("photo.gif", PICTURE, "image/gif"),
    );
    const { glint, page } = await show(mail({}, content));
    const shown = page.blocks.map(({ text, note, picture }) => (picture ? `picture ${picture.alt}` : (text ?? note)));
    assert.deepEqual(shown.filter(Boolean), [
        "One",
        "picture Our logo",
        "Two\n\nThree",
        "picture ",
        "1 picture from the web is left out. Loading it tells the sender that you read the message",
        "picture photo.gif",
    ]);
    // A picture in the text isn't called attached.
    assert.deepEqual(page.rows, [["photo.gif", PICTURE.length]]);
    assert.deepEqual(glint.servers, []);
});

test("a message that is signed can be read, and an encrypted one says why it can't", async () => {
    const glint = await desk({ "C:\\signed.p7m": SIGNED_BY_NET, "C:\\secret.p7m": ENCRYPTED_BY_NET });
    const signed = await glint.preview("Message", "C:\\signed.p7m");
    assert.equal(signed.texts[0], "It is signed. Whether the signature is right isn't checked here");
    const secret = await glint.preview("Message", "C:\\secret.p7m");
    assert.deepEqual(secret.texts, ["It is encrypted. Only a mail program that has the key can show what it says"]);
});

test("a message of Outlook has the same page", async () => {
    const glint = await desk({ "C:\\offer.msg": MESSAGE_BY_WINDOWS });
    const page = await glint.preview("Message", "C:\\offer.msg");
    assert.equal(page.title, "Offer for the roof");
    assert.equal(page.facts.From, "Anna Bérg <anna@example.com>");
});

test("a text of many megabytes is shown as far as a page can hold it, and that is said", async () => {
    const paragraphs = Array.from({ length: 50_000 }, (_, at) => `Paragraph ${at} has some words.`);
    const { page } = await show(mail({}, part("text/plain", paragraphs.join("\r\n\r\n"))));
    assert.match(page.texts[0], /^Paragraph 0 has some words\\\.\n\nParagraph 1 /);
    assert.equal(page.texts.at(-1), "There is more in it than the page shows. “Convert…” writes all of it");
    const pictures = Array.from({ length: 30 }, () => file("photo.gif", PICTURE, "image/gif"));
    const { page: album } = await show(mail({}, several("mixed", ...pictures)));
    assert.equal(album.blocks.filter(({ picture }) => picture).length, 20);
});

test("a message that says nothing has a page as well", async () => {
    const { page } = await show("Subject: \r\n\r\n");
    assert.deepEqual([page.title, page.facts, page.texts], ["No subject", {}, []]);
});

test("a file that has no message in it says so", async () => {
    const files = { "C:\\empty.eml": "", "C:\\page.eml": "<html>Hello</html>", "C:\\zero.msg": bytesOf("\0\0\0\0") };
    const glint = await desk(files);
    for (const path of Object.keys(files)) {
        await assert.rejects(glint.preview("Message", path), { message: "There is no message in it" }, path);
    }
});
