import assert from "node:assert/strict";
import { test } from "node:test";
import { bytesOf } from "../bytes/bytes.ts";
import { box, desk, file, mail, part, SENT, several } from "./making.ts";
import { MESSAGE_BY_WINDOWS } from "./others.ts";

const HOUR = 3_600_000;

/** A message that was sent so many hours after the usual one. */
const later = (hours: number, fields: Readonly<Record<string, string>> = {}, content?: string): string =>
    mail({ Date: new Date(SENT + hours * HOUR).toUTCString(), ...fields }, content);

const PLAN = several("mixed", part("text/plain", "Here it is"), file("plan.pdf", "12345"));

const BOX = "C:\\Mail\\Inbox.mbox";

const INBOX = box(
    later(0),
    later(2, { From: "Per Lind <per@example.net>", Subject: "The plan", "X-Gmail-Labels": "Inbox,Work" }, PLAN),
    later(1, { From: "carla@example.com", Subject: "" }),
);

async function show(data: string) {
    const glint = await desk({ [BOX]: data });
    return { glint, page: await glint.preview("Mailbox", BOX) };
}

test("a mailbox has all its messages in a table, the newest first", async () => {
    const { page } = await show(INBOX);
    assert.equal(page.title, "Inbox");
    const size = box(later(0)).length;
    assert.deepEqual(page.rows.at(-1), ["Anna Berg", "Offer for the roof", SENT, null, size, ""]);
    assert.deepEqual(
        page.rows.slice(0, 2).map((row) => row.toSpliced(4, 1)),
        [
            ["Per Lind", "The plan", SENT + 2 * HOUR, 1, "Inbox, Work"],
            ["carla@example.com", "No subject", SENT + HOUR, null, ""],
        ],
    );
});

test("words that somebody types are looked for in subjects, people and labels, whatever their letters are like", async () => {
    const { page } = await show(INBOX);
    const found = { "": 3, PLAN: 1, "berg offer": 1, "example.com": 2, work: 1, "berg plan": 0 };
    for (const [words, count] of Object.entries(found)) {
        await page.fill("words", words);
        assert.equal(page.rows.length, count, words);
    }
});

test("a message opens in place of the list, and leads back to it", async () => {
    const { page } = await show(INBOX);
    await page.tick(2);
    for (const [row, title, text] of [
        [0, "The plan", "Here it is"],
        [2, "Offer for the roof", "Hello"],
    ] as const) {
        await page.open(row);
        assert.deepEqual([page.title, page.texts[0]], [title, text]);
        await page.press("Back");
        assert.deepEqual([page.title, page.rows.length, page.facts], ["Inbox", 3, {}]);
    }
    await page.press("Save 1 message");
    assert.deepEqual(page.notices, ["1 message is saved in “Inbox”"]);
});

test("messages that are ticked are saved as single files, also those that a search hides", async () => {
    const { glint, page } = await show(INBOX);
    await page.tick(0);
    await page.fill("words", "berg");
    await page.tick(0);
    await page.press("Save 2 messages");
    const [, first, second, ...others] = glint.paths;
    assert.match(first, /^C:\\Mail\\Inbox\\2026-12-\d\d Per Lind, The plan\.eml$/);
    assert.match(second, /^C:\\Mail\\Inbox\\2026-12-\d\d Anna Berg, Offer for the roof\.eml$/);
    assert.deepEqual(others, []);
    assert.equal(glint.text(second), `${later(0)}\r\n`);
    assert.equal(glint.item(first).modified?.getTime(), SENT + 2 * HOUR);
    assert.deepEqual(page.notices, ["2 messages are saved in “Inbox”"]);
});

test("a message that is gone from its mailbox meanwhile is named, and no other one is saved in its place", async () => {
    const [one, two, six, three] = ["One", "Two", "Six", "Three"].map((Subject, at) => later(at, { Subject }));
    const saved = `${one}\r\n`;
    const missing = "There is no message in it";
    // "Six" is as long as "Two". Of the last message, only a part can be there yet when the list is made.
    for (const [before, after, ...gone] of [
        [box(one, two, six), box(one, six), "Six", "Two"],
        [box(one, two, three), box(one, three, two), "Three", "Two"],
        [box(one, two).slice(0, -9), box(one, two), "Two"],
    ]) {
        const { glint, page } = await show(before);
        glint.add(BOX, after);
        await page.tick(...page.rows.keys());
        await page.press(`Save ${page.rows.length} messages`);
        const problems = gone.map((subject) => [subject, missing]);
        assert.deepEqual(page.list("table").rows, problems);
        const [, file, ...others] = glint.paths;
        assert.deepEqual([glint.text(file), others], [saved, []]);
        await assert.rejects(page.open(0), { message: missing });
    }
    // What several machines send can have the same second and the same length.
    const alarms = ["db-1 is full", "db-2 is full", "db-3 is full"].map((Subject) => mail({ Subject }));
    const full = await show(box(...alarms));
    full.glint.add(BOX, box(...alarms.slice(1)));
    await full.page.tick(0, 1, 2);
    await full.page.press("Save 3 messages");
    assert.equal(full.page.list("table").rows.length, 3);
    assert.deepEqual(full.glint.paths, [BOX]);
    // New mail behind it changes nothing.
    const { glint, page } = await show(box(one));
    glint.add(BOX, box(one, two));
    await page.tick(0);
    await page.press("Save 1 message");
    assert.equal(glint.text(glint.paths[1]), saved);
});

test("a message opens in the mail program as a file of its own", async () => {
    const { glint, page } = await show(INBOX);
    await page.tick(2);
    await page.press("Open in the mail program");
    assert.equal(glint.opened.length, 1);
    assert.match(glint.opened[0], /Anna Berg, Offer for the roof\.eml$/);
    assert.equal(glint.text(glint.opened[0]), `${later(0)}\r\n`);
});

test("a right click means that message alone, or all that are ticked when it is one of them", async () => {
    const { glint, page } = await show(INBOX);
    await page.tick(0, 1);
    const [here, inProgram] = ["Read here", "Open in the mail program"];
    assert.deepEqual(page.menu(0), [here, inProgram, "Save 2 messages"]);
    assert.deepEqual(page.menu(2), [here, inProgram, "Save 1 message"]);
    await page.choose("Save 1 message", 2);
    await page.choose("Save 2 messages", 0);
    assert.deepEqual(page.notices, ["1 message is saved in “Inbox”", "2 messages are saved in “Inbox (2)”"]);
    await page.choose(inProgram, 2);
    assert.match(glint.opened.join(), /Anna Berg, Offer for the roof\.eml$/);
    await page.choose(inProgram, 1);
    assert.equal(glint.opened.length, 3);
    await page.choose(here, 0);
    assert.equal(page.title, "The plan");
});

test("a long mailbox is read from its end, and whoever stops that has the last messages", async () => {
    const text = part("text/plain", "x".repeat(1_000_000));
    const messages = Array.from({ length: 40 }, (_, at) => later(at, { Subject: `Number ${at}` }, text));
    const glint = await desk({ [BOX]: box(...messages) });
    const page = glint.begin("Mailbox", BOX);
    page.stop(({ done = 0 }) => done > 0);
    await page.done;
    assert.equal(page.rows[0][1], "Number 39");
    assert.ok(page.rows.length < 10);
    assert.ok(glint.reads[BOX] < 12_000_000);
});

test("more messages than a table can have are all searched, sorted and counted", async () => {
    const count = 6_000;
    const messages = Array.from({ length: count }, (_, at) =>
        later(at, { From: `p${at % 7}@example.com`, Subject: `Number ${count - at}` }),
    );
    const { page } = await show(box(...messages));
    const { table } = page.blocks.find(({ table }) => table);
    assert.deepEqual([page.rows.length, table.total], [5_000, count]);
    assert.equal(page.rows[0][1], "Number 1");
    await page.fill("order", "oldest");
    assert.equal(page.rows[0][1], `Number ${count}`);
    await page.fill("order", "subject");
    assert.deepEqual([page.rows[0][1], page.rows[4_999][1]], ["Number 1", "Number 5000"]);
    await page.fill("order", "sender");
    assert.deepEqual([page.rows[0][0], page.rows[4_999][0]], ["p0@example.com", "p5@example.com"]);
    await page.fill("words", `number ${count}`);
    assert.deepEqual(
        page.rows.map(([from]) => from),
        ["p0@example.com"],
    );
});

test("a file without messages, and a mailbox that only Outlook Express can read, say so", async () => {
    const files = { "C:\\empty.mbox": "", "C:\\text.mbox": "Dear Anna,\r\nhello", "C:\\old.mbx": "JMF9\0\0\0\0" };
    const glint = await desk(files);
    const problems = [
        "There are no messages in it",
        "There are no messages in it",
        "It is a mailbox of Outlook Express, which only that program can read",
    ];
    for (const [at, path] of Object.keys(files).entries()) {
        await assert.rejects(glint.preview("Mailbox", path), { message: problems[at] });
    }
});

test("all mail in folders and in those below them is in one list, wherever it comes from", async () => {
    const glint = await desk({
        "C:\\Mail\\one.eml": later(0),
        "C:\\Mail\\Older\\two.MSG": MESSAGE_BY_WINDOWS,
        "C:\\Mail\\Older\\Inbox.mbox": INBOX,
        "C:\\Mail\\notes.txt": "Subject: no mail",
        "C:\\three.eml": later(3, { Subject: "Three" }),
    });
    const page = await glint.run("Look through mail…", "C:\\Mail", "C:\\three.eml");
    assert.equal(page.title, "Mail");
    assert.deepEqual(
        page.rows.map((row) => row[1]),
        ["Three", "The plan", "No subject", "Offer for the roof", "Offer for the roof", "Offer for the roof"],
    );
    await page.tick(0);
    await page.press("Show in its folder");
    assert.deepEqual(glint.revealed, ["C:\\three.eml"]);
    await page.press("Open in the mail program");
    assert.deepEqual(glint.opened, ["C:\\three.eml"]);
    await page.tick(1);
    await page.press("Save 2 messages");
    assert.equal(glint.paths.filter((path) => path.startsWith("C:\\Mail\\Messages\\")).length, 2);
});

test("who mail went to stands in the list where that isn't the same person for all of it", async () => {
    const glint = await desk({
        "C:\\In\\one.eml": later(0),
        "C:\\In\\two.eml": later(1),
        "C:\\Sent\\three.eml": later(2, { To: "Carla Diaz <carla@example.com>" }),
    });
    const lastOf = async (...paths: string[]) => {
        const page = await glint.run("Look through mail…", ...paths);
        const { table } = page.blocks.find(({ table }) => table);
        return [table.columns.at(-1).title, ...page.rows.map((row) => row.at(-1))];
    };
    assert.deepEqual((await lastOf("C:\\In"))[0], "Size");
    assert.deepEqual(await lastOf("C:\\In", "C:\\Sent"), ["To", "Carla Diaz", "Ben", "Ben"]);
});

test("a file that can't be read is named below the list, and the others are in it", async () => {
    const files = {
        "C:\\good.eml": later(0),
        "C:\\zero.eml": bytesOf("\0\0\0\0"),
        "C:\\locked.eml": { data: later(0), fails: "Access is denied" },
    };
    const page = await (await desk(files)).run("Look through mail…", ...Object.keys(files));
    assert.equal(page.rows.length, 1);
    assert.deepEqual(page.texts, ["2 problems"]);
    const problems = Object.fromEntries(page.list("table").rows);
    assert.deepEqual(problems, { "locked.eml": "Access is denied", "zero.eml": "There is no message in it" });
});

test("a folder without mail says that there is none", async () => {
    const glint = await desk({ "C:\\Photos\\a.jpg": "x" });
    await assert.rejects(glint.run("Look through mail…", "C:\\Photos"), { message: "There is no mail in it" });
});
