import assert from "node:assert/strict";
import { test } from "node:test";
import type { Glint, Page } from "glint/test";
import { bytesOf } from "../bytes/bytes.ts";
import { box, desk, file, lines, mail, part, PICTURE, SENT, several } from "./making.ts";
import { compound, message, type Property } from "./making-outlook.ts";
import { MESSAGE_BY_WINDOWS } from "./others.ts";

const COMMAND = "Convert…";

const contact = (name: string, ...more: readonly string[]): string =>
    lines("BEGIN:VCARD", `FN:${name}`, ...more, "END:VCARD", "");

/** What the person can choose for these files. */
async function targetsFor(glint: Glint, ...paths: readonly string[]): Promise<string[]> {
    const { blocks } = await glint.run(COMMAND, ...paths);
    const [target] = blocks.find(({ form }) => form).form;
    return target.of.map(({ value }: { value: string }) => value);
}

/** Chooses what the files are turned into, and has it done. */
async function convert(glint: Glint, target: string, ...paths: readonly string[]): Promise<Page> {
    const page = await glint.run(COMMAND, ...paths);
    await page.fill("target", target);
    await page.press("Convert");
    return page;
}

const newOnes = (glint: Glint, ...paths: readonly string[]): string[] =>
    glint.paths.filter((path) => !paths.includes(path));

test("only what can become of the chosen files is offered", async () => {
    const paths = ["C:\\a.eml", "C:\\b.msg", "C:\\c.mbox", "C:\\d.vcf", "C:\\e.vcf", "C:\\f.ics"];
    const glint = await desk(Object.fromEntries(paths.map((path) => [path, "x"])));
    const [eml, msg, mbox, vcf, vcf2, ics] = paths;
    assert.deepEqual(await targetsFor(glint, eml), ["mbox", "html", "text"]);
    assert.deepEqual(await targetsFor(glint, msg), ["eml", "mbox", "html", "text"]);
    assert.deepEqual(await targetsFor(glint, mbox), ["eml", "html", "text"]);
    assert.deepEqual(await targetsFor(glint, vcf), ["table", "single"]);
    assert.deepEqual(await targetsFor(glint, vcf, vcf2), ["table", "single", "one"]);
    assert.deepEqual(await targetsFor(glint, ics), ["table"]);
    const page = await glint.run(COMMAND, eml, vcf, ics);
    await page.fill("target", "html");
    assert.ok(page.texts.includes("2 files stay as they are"));
});

test("a message of Outlook becomes one that all mail programs open, beside it and as old as it", async () => {
    const glint = await desk({ "C:\\offer.msg": MESSAGE_BY_WINDOWS });
    const page = await convert(glint, "eml", "C:\\offer.msg");
    const text = glint.text("C:\\offer.eml");
    assert.match(text, /^Subject: Offer for the roof\r$/m);
    assert.match(text, /^Content-Type: application\/pdf;/m);
    assert.equal(glint.item("C:\\offer.eml").modified?.getTime(), SENT);
    assert.deepEqual([page.notices, glint.revealed], [["1 file is written"], ["C:\\offer.eml"]]);
    assert.equal(page.isOpen, false);
});

test("a mailbox becomes a folder with a file for each message, byte by byte as it came", async () => {
    const plain = mail({}, part("text/plain", "From here on\r\nit is text"));
    const glint = await desk({ "C:\\Inbox.mbox": box(plain, mail({ Subject: "Two" }), mail({ Subject: "Two" })) });
    await convert(glint, "eml", "C:\\Inbox.mbox");
    const made = newOnes(glint, "C:\\Inbox.mbox").toSorted();
    assert.deepEqual(
        made.map((path) => path.replace(/\d{4}-\d\d-\d\d/, "date")),
        [
            "C:\\Inbox\\date Anna Berg, Offer for the roof.eml",
            "C:\\Inbox\\date Anna Berg, Two (2).eml",
            "C:\\Inbox\\date Anna Berg, Two.eml",
        ],
    );
    assert.equal(glint.text(made[0]), `${plain}\r\n`);
    assert.deepEqual(glint.revealed, ["C:\\Inbox"]);
});

test("messages of all kinds become one mailbox, the oldest first", async () => {
    const files = {
        "C:\\new.eml": mail({ Subject: "New", Date: "Thu, 24 Dec 2026 10:00:00 +0000" }),
        "C:\\offer.msg": MESSAGE_BY_WINDOWS,
        "C:\\old.eml": mail({ Subject: "Old", Date: "Mon, 21 Dec 2026 10:00:00 +0000" }, part("text/plain", "From a")),
    };
    const glint = await desk(files);
    await convert(glint, "mbox", ...Object.keys(files));
    const messages = glint
        .text("C:\\Messages.mbox")
        .split(/^From MAILER-DAEMON /m)
        .slice(1);
    assert.deepEqual(
        messages.map((text) => [text.slice(0, 24), /^Subject: (.*)\r$/m.exec(text)?.[1]]),
        [
            ["Mon Dec 21 10:00:00 2026", "Old"],
            ["Wed Dec 23 09:11:12 2026", "Offer for the roof"],
            ["Thu Dec 24 10:00:00 2026", "New"],
        ],
    );
    assert.match(messages[0], /^>From a\r$/m);
});

test("a message becomes a page that needs nothing from the web, or a text", async () => {
    const html = 'Hello <b>Ben</b><script>alert(1)</script><img src="cid:a@b"><img src="https://example.com/seen">';
    const related = several("related", part("text/html", html), file("logo.gif", PICTURE, "image/gif", "a@b"));
    const glint = await desk({ "C:\\offer.eml": mail({}, related) });
    await convert(glint, "html", "C:\\offer.eml");
    const page = glint.text("C:\\offer.html");
    assert.match(page, /^<!DOCTYPE html>/);
    assert.match(page, /Hello <b>Ben<\/b>/);
    assert.ok(page.includes(`data:image/gif;base64,${PICTURE.toBase64()}`));
    assert.doesNotMatch(page, /script|https?:/);
    await convert(glint, "text", "C:\\offer.eml");
    const text = glint.text("C:\\offer.txt");
    assert.match(text, /^Subject: Offer for the roof\r\nFrom: Anna Berg <anna@example\.com>\r\n[^]*\r\n\r\nHello Ben$/);
});

test("a table has all contacts of several files, and another one all events", async () => {
    const files = {
        "C:\\a.vcf": contact("Anna", "TEL:1"),
        "C:\\b.vcf": contact("Ben") + contact("Carla"),
        "C:\\c.ics": lines("BEGIN:VCALENDAR", "BEGIN:VEVENT", "SUMMARY:Meeting", "END:VEVENT", "END:VCALENDAR"),
    };
    const glint = await desk(files);
    const page = await convert(glint, "table", ...Object.keys(files));
    assert.equal(glint.text("C:\\Contacts.csv"), "\ufeffName,Phone\r\nAnna,1\r\nBen,\r\nCarla,\r\n");
    assert.equal(glint.text("C:\\Events.csv"), "\ufeffEvent\r\nMeeting\r\n");
    assert.deepEqual(page.notices, ["2 files are written"]);
    await convert(glint, "table", "C:\\b.vcf");
    assert.equal(glint.text("C:\\b.csv"), "\ufeffName\r\nBen\r\nCarla\r\n");
});

test("contacts are taken apart into single files and put together again, each of them unchanged", async () => {
    const all = contact("Anna/Berg", "NOTE:a") + contact("Ben").trimEnd();
    const glint = await desk({ "C:\\all.vcf": all });
    await convert(glint, "single", "C:\\all.vcf");
    const single = ["C:\\all\\Anna-Berg.vcf", "C:\\all\\Ben.vcf"];
    assert.deepEqual(newOnes(glint, "C:\\all.vcf"), single);
    await convert(glint, "one", ...single);
    assert.equal(glint.text("C:\\all\\Contacts.vcf"), `${all}\r\n`);
    const page = await convert(glint, "single", single[1]);
    assert.deepEqual(page.list("table").rows, [["Ben.vcf", "There is only one contact in it"]]);
});

test("a file that can't be read is named, the others are converted, and the page stays open", async () => {
    const glint = await desk({ "C:\\bad.msg": bytesOf("no message"), "C:\\offer.msg": MESSAGE_BY_WINDOWS });
    const page = await convert(glint, "eml", "C:\\bad.msg", "C:\\offer.msg");
    assert.deepEqual(newOnes(glint, "C:\\bad.msg", "C:\\offer.msg"), ["C:\\offer.eml"]);
    assert.equal(page.list("table").rows.length, 1);
    assert.equal(page.list("table").rows[0][0], "bad.msg");
    assert.deepEqual([page.isOpen, page.notices], [true, ["1 file is written"]]);
});

test("a file with nothing in it is named, and doesn't pass for one that is converted", async () => {
    const files = {
        "C:\\old.ics": lines("BEGIN:VCALENDAR", "END:VCALENDAR", ""),
        "C:\\old.vcf": "",
        "C:\\Old.mbox": "\n",
        "C:\\new.vcf": contact("Anna"),
        "C:\\New.mbox": box(mail()),
    };
    const nothing: [string, string, string][] = [
        ["table", "old.ics", "There are no events in it"],
        ["table", "old.vcf", "There are no contacts in it"],
        ["single", "old.vcf", "There are no contacts in it"],
        ["eml", "Old.mbox", "There are no messages in it"],
        ["text", "Old.mbox", "There are no messages in it"],
    ];
    const glint = await desk(files);
    for (const [target, name, problem] of nothing) {
        const page = await convert(glint, target, `C:\\${name}`);
        assert.deepEqual(page.list("table").rows, [[name, problem]], target);
        assert.deepEqual([page.isOpen, page.notices, glint.paths.length], [true, [], 5], target);
    }
    // The others are still converted.
    const contacts = await convert(glint, "one", "C:\\old.vcf", "C:\\new.vcf");
    assert.equal(glint.text("C:\\Contacts.vcf"), files["C:\\new.vcf"]);
    const messages = await convert(glint, "mbox", "C:\\Old.mbox", "C:\\New.mbox");
    assert.match(glint.text("C:\\Messages.mbox"), /^Subject: Offer for the roof\r$/m);
    for (const page of [contacts, messages]) {
        assert.deepEqual([page.isOpen, page.notices, page.list("table").rows.length], [true, ["1 file is written"], 1]);
    }
});

test("a new message says which file is missing in it", async () => {
    const link: Property[] = [
        [0x3707001f, "On the server.docx"],
        [0x37050003, 7],
    ];
    const glint = await desk({ "C:\\offer.msg": compound(message([[0x0037001f, "Offer"]], { files: [[link]] })) });
    const page = await convert(glint, "eml", "C:\\offer.msg");
    assert.deepEqual(page.list("table").rows, [
        ["offer.msg", "The new file is without “On the server.docx”, which can't be read"],
    ]);
    assert.ok(glint.has("C:\\offer.eml"));
});

test("no mailbox is left behind when none of the messages can be read", async () => {
    const files = { "C:\\one.msg": bytesOf("x"), "C:\\two.msg": bytesOf("y") };
    const glint = await desk(files);
    await assert.rejects(convert(glint, "mbox", ...Object.keys(files)), {
        message: "None of the messages can be read",
    });
    assert.deepEqual(newOnes(glint, ...Object.keys(files)), []);
});
