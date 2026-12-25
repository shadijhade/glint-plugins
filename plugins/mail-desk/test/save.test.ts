import assert from "node:assert/strict";
import { test } from "node:test";
import { box, desk, file, mail, part, PICTURE, SENT, several } from "./making.ts";
import { MESSAGE_BY_WINDOWS } from "./others.ts";

/** A message with these files in it. */
const withFiles = (subject: string, ...files: readonly string[]): string =>
    mail({ Subject: subject }, several("mixed", part("text/plain", "Hello"), ...files));

const LOGO = several(
    "related",
    part("text/html", 'Hello <img src="cid:logo@example">'),
    file("logo.gif", PICTURE, "image/gif", "logo@example"),
);

const PLAN = file("plan.pdf", "12345");

const COMMAND = "Save attachments…";

test("all that is attached to the mail in a folder is in one list, and pictures of the text aren't ticked", async () => {
    const glint = await desk({
        "C:\\Mail\\one.eml": withFiles("One", LOGO, PLAN),
        "C:\\Mail\\Older\\Inbox.mbox": box(withFiles("Two", file("notes.txt", "abc")), mail()),
    });
    const page = await glint.run(COMMAND, "C:\\Mail");
    assert.deepEqual(page.rows.toSorted(), [
        ["logo.gif", PICTURE.length, "In the text", "One", "Anna Berg", SENT],
        ["notes.txt", 3, "Attached", "Two", "Anna Berg", SENT],
        ["plan.pdf", 5, "Attached", "One", "Anna Berg", SENT],
    ]);
    await page.press("Save 2 files");
    assert.deepEqual(glint.paths.slice(2).toSorted(), [
        "C:\\Mail\\Attachments\\notes.txt",
        "C:\\Mail\\Attachments\\plan.pdf",
    ]);
    assert.deepEqual(page.notices, ["2 files are saved in “Attachments”"]);
    assert.deepEqual([glint.revealed, page.isOpen], [["C:\\Mail\\Attachments"], false]);
    assert.equal(glint.item("C:\\Mail\\Attachments\\plan.pdf").modified?.getTime(), SENT);
    assert.deepEqual(glint.downloads, glint.paths.slice(2), "Windows and Office are careful with them");
});

test("the files stand in the order of the messages, however long it takes to read one of them", async () => {
    const glint = await desk({
        "C:\\one.eml": withFiles("One", file("film.mp4", "1".repeat(5_000_000)), PLAN),
        "C:\\two.eml": withFiles("Two", PLAN),
    });
    const page = await glint.run(COMMAND, "C:\\one.eml", "C:\\two.eml");
    assert.deepEqual(
        page.rows.map(([name, , subject]) => [name, subject]),
        [
            ["film.mp4", "One"],
            ["plan.pdf", "One"],
            ["plan.pdf", "Two"],
        ],
    );
});

test("what is attached to several messages is saved once, and another file of that name beside it", async () => {
    const glint = await desk({
        "C:\\one.eml": withFiles("One", PLAN),
        "C:\\two.eml": withFiles("Two", PLAN, file("other.pdf", "12345"), file("plan.pdf", "another")),
    });
    const page = await glint.run(COMMAND, "C:\\one.eml", "C:\\two.eml");
    await page.press("Save 4 files");
    assert.deepEqual(glint.paths.slice(2), ["C:\\Attachments\\plan.pdf", "C:\\Attachments\\plan (2).pdf"]);
    assert.equal(glint.text("C:\\Attachments\\plan (2).pdf"), "another");
    assert.deepEqual(page.notices, ["2 files are saved in “Attachments”", "2 copies of the same files are left out"]);
});

test("the files of each message can go into a folder with its date, sender and subject", async () => {
    const glint = await desk({
        "C:\\one.eml": withFiles("Roof: offer 1/2", PLAN),
        "C:\\two.eml": withFiles("Two", PLAN),
    });
    const page = await glint.run(COMMAND, "C:\\one.eml", "C:\\two.eml");
    await page.fill("folders", true);
    await page.press("Save 2 files");
    const folders = glint.paths.slice(2).map((path) => path.split("\\").slice(1));
    assert.deepEqual(
        folders.map(([all, folder, name]) => [all, folder.replace(/^[\d-]+/, "date"), name]),
        [
            ["Attachments", "date Anna Berg, Roof offer 1-2", "plan.pdf"],
            ["Attachments", "date Anna Berg, Two", "plan.pdf"],
        ],
    );
});

test("only what is ticked is saved, also when a search hides some of it", async () => {
    const names = Array.from({ length: 12 }, (_, at) => `scan ${at + 1}.pdf`);
    const glint = await desk({ "C:\\one.eml": withFiles("One", ...names.map((name) => file(name, name))) });
    const page = await glint.run(COMMAND, "C:\\one.eml");
    await page.fill("words", "scan 1");
    assert.deepEqual(
        page.rows.map(([name]) => name),
        ["scan 1.pdf", "scan 10.pdf", "scan 11.pdf", "scan 12.pdf"],
    );
    await page.untick(0, 1, 2, 3);
    await page.press("Save 8 files");
    assert.deepEqual(
        glint.paths.slice(1),
        names.slice(1, 9).map((name) => `C:\\Attachments\\${name}`),
    );
});

test("what can't be saved is named, no folder is made for nothing, and the page stays open", async () => {
    const glint = await desk({ "C:\\one.eml": withFiles("One", file("setup.exe", "MZ")) });
    const page = await glint.run(COMMAND, "C:\\one.eml");
    assert.deepEqual(page.list("files").ticked, [], "nobody wants a program without knowing it");
    await page.tick(0);
    await page.press("Save 1 file");
    assert.deepEqual(page.texts, ["1 problem"]);
    assert.deepEqual(page.list("table").rows, [["setup.exe", "Glint lets no plugin write files of this type"]]);
    assert.deepEqual([page.isOpen, page.notices, glint.paths], [true, [], ["C:\\one.eml"]]);
    assert.ok(!glint.has("C:\\Attachments"));
});

test("what is saved isn't ticked any more, where something is wrong with another file", async () => {
    const glint = await desk({ "C:\\one.eml": withFiles("One", PLAN, file("setup.exe", "MZ")) });
    const page = await glint.run(COMMAND, "C:\\one.eml");
    await page.tick(1);
    await page.press("Save 2 files");
    assert.deepEqual([page.texts, page.notices], [["1 problem"], ["1 file is saved in “Attachments”"]]);
    await page.press("Save 1 file");
    assert.deepEqual(glint.paths.slice(1), ["C:\\Attachments\\plan.pdf"]);
});

test("a file that is gone from its message meanwhile is named, and no other one is saved in its place", async () => {
    const files = [file("notes.txt", "abc"), file("photo.jpg", "jpg")];
    const glint = await desk({
        "C:\\one.eml": withFiles("One", PLAN, ...files),
        "C:\\two.eml": withFiles("Two", PLAN),
    });
    const page = await glint.run(COMMAND, "C:\\one.eml", "C:\\two.eml");
    glint.add("C:\\one.eml", withFiles("One", ...files));
    await page.press("Save 4 files");
    const missing = "It is missing in the message";
    assert.deepEqual(page.list("table").rows, [
        ["plan.pdf", missing],
        ["notes.txt", missing],
        ["photo.jpg", missing],
    ]);
    assert.deepEqual(
        [page.notices, glint.paths.slice(2)],
        [["1 file is saved in “Attachments”"], ["C:\\Attachments\\plan.pdf"]],
    );
    assert.equal(glint.text("C:\\Attachments\\plan.pdf"), "12345");
    assert.ok(page.buttons.includes("Save 3 files"), page.buttons.join());
});

test("a message in a message of Outlook is saved as one that all programs can open", async () => {
    const glint = await desk({ "C:\\offer.msg": MESSAGE_BY_WINDOWS });
    const page = await glint.run(COMMAND, "C:\\offer.msg");
    await page.press("Save 2 files");
    assert.deepEqual(glint.paths.slice(1), ["C:\\Attachments\\Offer.pdf", "C:\\Attachments\\Old offer.eml"]);
    assert.match(glint.text("C:\\Attachments\\Old offer.eml"), /^Subject: Old offer\r$/m);
});

test("mail with nothing attached says so", async () => {
    const glint = await desk({ "C:\\one.eml": mail() });
    await assert.rejects(glint.run(COMMAND, "C:\\one.eml"), { message: "There is nothing attached to it" });
});
