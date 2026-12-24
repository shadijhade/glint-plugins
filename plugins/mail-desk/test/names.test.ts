import assert from "node:assert/strict";
import { test } from "node:test";
import { bytesOf } from "../bytes/bytes.ts";
import { desk, mail } from "./making.ts";
import { MESSAGE_BY_WINDOWS } from "./others.ts";

const COMMAND = "Name by date and sender…";

/** A message that was sent on this day at noon, whichever time zone the test runs in. */
function sentOn(day: number, subject = "Offer for the roof"): string {
    const noon = new Date(2026, 11, day, 12, 30);
    return mail({ Subject: subject, Date: noon.toUTCString() });
}

test("messages are called by their date, sender and subject, once the person has seen the names and agrees", async () => {
    const files = { "C:\\1.eml": sentOn(23), "C:\\2.eml": sentOn(24, "Re: Offer / roof?") };
    const glint = await desk(files);
    const page = await glint.run(COMMAND, ...Object.keys(files));
    assert.deepEqual(page.rows, [
        ["1.eml", "2026-12-23 Anna Berg, Offer for the roof.eml"],
        ["2.eml", "2026-12-24 Anna Berg, Re Offer - roof.eml"],
    ]);
    await page.press("Rename 2 messages");
    assert.equal(glint.plans[0].title, "Rename 2 messages");
    assert.deepEqual(
        glint.paths,
        page.rows.map(([, name]) => `C:\\${name}`),
    );
    assert.deepEqual([page.notices, page.isOpen], [["2 messages are renamed"], false]);
});

test("a person can have other parts in the name, and other words between them", async () => {
    const glint = await desk({ "C:\\1.eml": sentOn(23) });
    const page = await glint.run(COMMAND, "C:\\1.eml");
    const names = {
        "{subject} from {from} at {time}": "Offer for the roof from Anna Berg at 12.30.eml",
        "to {to}: {date}": "to Ben 2026-12-23.eml",
        "{unknown} {date}": "{unknown} 2026-12-23.eml",
    };
    for (const [pattern, name] of Object.entries(names)) {
        await page.fill("pattern", pattern);
        assert.deepEqual(page.rows, [["1.eml", name]]);
    }
});

test("a name that is the same for all of them can't be chosen", async () => {
    const glint = await desk({ "C:\\1.eml": sentOn(23) });
    const page = await glint.run(COMMAND, "C:\\1.eml");
    await page.fill("pattern", "mail");
    const [field] = page.blocks.find(({ form }) => form).form;
    assert.equal(field.wrong, "Without one of {date} {time} {from} {to} {subject}, all of them get the same name");
    await assert.rejects(page.press("Rename 1 message"), /can't be pressed/);
});

test("messages with the same name get numbers, and none gets the name of a file that is there already", async () => {
    const name = "2026-12-23 Anna Berg, Offer for the roof";
    const files = {
        [`C:\\${name}.eml`]: sentOn(24),
        "C:\\b.eml": sentOn(23),
        "C:\\c.eml": sentOn(23),
        "C:\\Other\\d.eml": sentOn(23),
    };
    const page = await (await desk(files)).run(COMMAND, ...Object.keys(files));
    assert.deepEqual(page.rows, [
        [`${name}.eml`, "2026-12-24 Anna Berg, Offer for the roof.eml"],
        ["b.eml", `${name} (2).eml`],
        ["c.eml", `${name} (3).eml`],
        ["d.eml", `${name}.eml`],
    ]);
});

test("messages that have these names already keep them, also those with a number", async () => {
    const name = "2026-12-23 Anna Berg, Offer for the roof";
    const files = { [`C:\\${name}.eml`]: sentOn(23), [`C:\\${name} (2).eml`]: sentOn(23) };
    const page = await (await desk(files)).run(COMMAND, ...Object.keys(files));
    assert.deepEqual([page.rows, page.texts], [[], ["All of them have these names already"]]);
});

test("nothing happens when the person doesn't agree, and with some of them only to those", async () => {
    const files = { "C:\\1.eml": sentOn(23), "C:\\2.eml": sentOn(24) };
    let answer: boolean | number[] = false;
    const glint = await desk(files, { agrees: () => answer });
    const page = await glint.run(COMMAND, ...Object.keys(files));
    await page.press("Rename 2 messages");
    assert.deepEqual([glint.paths, page.notices, page.isOpen], [Object.keys(files), [], true]);
    answer = [1];
    await page.press("Rename 2 messages");
    assert.deepEqual(glint.paths, ["C:\\1.eml", "C:\\2026-12-24 Anna Berg, Offer for the roof.eml"]);
    assert.deepEqual(page.notices, ["1 message is renamed"]);
});

test("all messages of a folder and of those below it are named, and what can't be read is said", async () => {
    const glint = await desk({
        "C:\\Mail\\a.eml": sentOn(23),
        "C:\\Mail\\Older\\b.msg": MESSAGE_BY_WINDOWS,
        "C:\\Mail\\zero.eml": bytesOf("\0\0\0\0"),
        "C:\\Mail\\notes.txt": "x",
    });
    const page = await glint.run(COMMAND, "C:\\Mail");
    const names = page.list("table 2").rows.map(([, name]) => name.replace(/^[\d-]+/, "date"));
    assert.deepEqual(names.toSorted(), [
        "date Anna Berg, Offer for the roof.eml",
        "date Anna Bérg, Offer for the roof.msg",
    ]);
    assert.deepEqual(page.list("table").rows, [["zero.eml", "There is no message in it"]]);
});

test("a folder without mail says so", async () => {
    const glint = await desk({ "C:\\Photos\\a.jpg": "x" });
    await assert.rejects(glint.run(COMMAND, "C:\\Photos"), { message: "There is no mail in it" });
});
