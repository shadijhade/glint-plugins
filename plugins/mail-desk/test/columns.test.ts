import assert from "node:assert/strict";
import { test } from "node:test";
import { startGlint } from "glint/test";
import { bytesOf, joined } from "../bytes/bytes.ts";
import plugin from "../main.ts";
import manifest from "../plugin.json" with { type: "json" };
import { desk, file, lines, mail, part, SENT, several } from "./making.ts";
import { compound, message } from "./making-outlook.ts";
import { MESSAGE_BY_WINDOWS } from "./others.ts";

const HELLO = part("text/plain", "Hello");

test("the columns say what a message is about, who wrote it to whom and when, and how much is attached", async () => {
    const glint = await desk({
        "C:\\a.eml": mail(
            { To: "Ben <ben@example.org>, carla@example.net" },
            several("mixed", HELLO, file("a.pdf", "1")),
        ),
        "C:\\b.msg": MESSAGE_BY_WINDOWS,
        "C:\\c.emlx": `9999\n${mail()}`,
    });
    const usual = { Subject: "Offer for the roof", From: "Anna Berg", To: "Ben", Sent: SENT, Attachments: 0 };
    assert.deepEqual(await glint.columns("C:\\a.eml"), { ...usual, To: "Ben, carla@example.net", Attachments: 1 });
    assert.deepEqual(await glint.columns("C:\\c.emlx"), usual);
    const { Subject, From, Sent, Attachments } = await glint.columns("C:\\b.msg");
    assert.deepEqual([Subject, From, Sent, Attachments], ["Offer for the roof", "Anna Bérg", SENT, 2]);
});

test("a large message is read only as far as the columns need it", async () => {
    const plan = file("plan.pdf", new Uint8Array(20_000_000));
    const about: [number, string][] = [
        [0x3707001f, "plan.pdf"],
        [0x370e001f, "application/pdf"],
    ];
    const content = [0x37010102, new Uint8Array(20_000_000)] as const;
    const large = message([[0x0037001f, "The plan"]], { files: [[[...about, content]]] });
    // What is attached to it stands anywhere in an EML, and all others of the columns have what they need in its head.
    const columns = manifest.columns.filter(({ label }) => label !== "Attachments");
    const files = { "C:\\large.eml": mail({}, several("mixed", HELLO, plan)), "C:\\large.msg": compound(large, 4096) };
    const glint = await startGlint({ plugin, manifest: { ...manifest, columns }, files });
    assert.equal((await glint.columns("C:\\large.eml")).From, "Anna Berg");
    assert.equal(glint.reads["C:\\large.eml"], 32_768);
    const all = await desk(files);
    assert.equal((await all.columns("C:\\large.eml")).Attachments, 1);
    const { Subject, Attachments } = await all.columns("C:\\large.msg");
    assert.deepEqual([Subject, Attachments], ["The plan", 1]);
    assert.ok(all.reads["C:\\large.msg"] < 1_000_000, `${all.reads["C:\\large.msg"]} bytes`);
});

test("a message with a whole mailbox in its text has only what is attached to itself", async () => {
    const text = "From a 1:11\r\nContent-Type: application/pdf\r\n".repeat(200_000);
    const plan = file("plan.pdf", "12345");
    const glint = await desk({ "C:\\a.eml": mail({}, several("mixed", part("text/plain", text), plan)) });
    assert.equal((await glint.columns("C:\\a.eml")).Attachments, 1);
});

test("a file in uuencode is counted with any rights, and a line that only looks like its beginning isn't", async () => {
    const counts = {
        "begin 644 a.txt": 1,
        "begin 0644 a.txt": 1,
        "begin 444 a.txt": 1,
        "begin 6 or 7 of them": 0,
        "begin 700": 0,
    };
    for (const [line, count] of Object.entries(counts)) {
        const text = lines("Hi", line, "#4&1F", "`", "end", "");
        const glint = await desk({ "C:\\a.eml": mail({}, part("text/plain", text)) });
        assert.equal((await glint.columns("C:\\a.eml")).Attachments, count, line);
        const { blocks } = await glint.preview("Message", "C:\\a.eml");
        assert.equal(blocks.filter(({ table }) => table).length, count, line);
    }
});

test("a message that is only online isn't downloaded for the columns", async () => {
    const glint = await desk({ "C:\\a.eml": { data: mail(), isOnline: true } });
    assert.deepEqual(Object.values(await glint.columns("C:\\a.eml")).filter(Boolean), []);
    assert.deepEqual([glint.reads["C:\\a.eml"] ?? 0, glint.log], [0, []]);
});

test("a file that is no message has nothing in the columns, and that is no fault", async () => {
    const files = {
        "C:\\empty.eml": "",
        "C:\\text.eml": "Hello world",
        "C:\\zero.msg": new Uint8Array(100),
        "C:\\cut.msg": MESSAGE_BY_WINDOWS.slice(0, 600),
        "C:\\random.emlx": joined([bytesOf("12\n"), Uint8Array.from({ length: 500 }, (_, at) => (at * 151) % 256)]),
    };
    const glint = await desk(files);
    for (const path of Object.keys(files)) {
        assert.deepEqual(Object.values(await glint.columns(path)).filter(Boolean), [], path);
    }
});
