import assert from "node:assert/strict";
import { test } from "node:test";
import { type Bytes, bytesOf, characters, viewOf } from "../bytes/bytes.ts";
import type { Message } from "../mail/message.ts";
import { messageIn } from "../mail/open.ts";
import { inFull } from "../mail/people.ts";
import { writeMessage } from "../mail/write.ts";
import { attachedMessage, desk, lines, SENT } from "./making.ts";
import { compound, type Folder, folderOf, message, type Property } from "./making-outlook.ts";
import { ENCRYPTED_BY_NET, MEETING_BY_WINDOWS, MESSAGE_BY_WINDOWS } from "./others.ts";

const KIND = 0x001a001f;
const SUBJECT = 0x0037001f;
const SUBMITTED = 0x00390040;
const NAME = 0x3707001f;
const DATA = 0x37010102;
const METHOD = 0x37050003;

/** Reads a message. Some of its texts are in the person's language. */
async function read(bytes: Bytes): Promise<Message> {
    await desk();
    return messageIn(bytes);
}

const readFolder = (folder: Folder, size?: number): Promise<Message> => read(compound(folder, size));

test("a message that Windows wrote is read with its people, its texts and its files", async () => {
    const found = await read(MESSAGE_BY_WINDOWS);
    assert.equal(found.subject, "Offer for the roof");
    assert.deepEqual(found.from.map(inFull), ["Anna Bérg <anna@example.com>"]);
    assert.deepEqual(found.to.map(inFull), ["Ben <ben@example.com>", "Per Lind"]);
    assert.deepEqual(found.cc.map(inFull), ["Carla <carla@example.com>"]);
    assert.equal(found.sent?.time, SENT);
    assert.match(found.bodies[0].html ?? "", /It costs <b>1\.250 €<\/b>\./);
    assert.deepEqual(
        found.attachments.map(({ name, size, isInText }) => [name, size, isInText]),
        [
            ["Offer.pdf", 5_600, false],
            ["logo.png", 12, true],
            ["Old offer.eml", 0, false],
        ],
    );
    assert.match(characters(await found.attachments[0].bytes()), /^%PDF/);
    const { subject, from, bodies } = await attachedMessage(found, 2);
    assert.deepEqual([subject, from[0].name, bodies[0].plain], ["Old offer", "Per Lind", "It was 1.300 €."]);
});

test("a meeting from an old Outlook, in large sectors and in a code page, says when and where it is", async () => {
    const { subject, kind, facts } = await read(MEETING_BY_WINDOWS);
    assert.deepEqual([subject, kind], ["Treffen für das Dach", "Appointment"]);
    assert.deepEqual(
        facts?.map(([name]) => name),
        ["Begins", "Ends", "Place"],
    );
    assert.equal(facts?.[2][1], "Köln, Raum 5");
});

test("each file is right to the last byte, in both kinds of sectors, whether it is short or long", async () => {
    // From 4,096 bytes on a file has sectors of its own. The last one here needs a table that the head has no room for.
    const sizes = [0, 1, 64, 65, 4_095, 4_096, 4_097, 9_000_000];
    for (const size of [512, 4096]) {
        const contents = sizes.map((length) => Uint8Array.from({ length }, (_, at) => (at * 31 + (at >> 9)) & 255));
        const files = contents.map((bytes, at): [Property[]] => [
            [
                [NAME, `${at}.bin`],
                [DATA, bytes],
            ],
        ]);
        const { attachments } = await readFolder(message([[SUBJECT, "Files"]], { files }), size);
        for (const [at, content] of contents.entries()) {
            assert.deepEqual(await attachments[at].bytes(), content, `${sizes[at]} bytes`);
        }
    }
});

test("texts of an old Outlook are read in the code page that the message has", async () => {
    const page = 0x3ffd0003;
    const { subject, to } = await readFolder(
        message(
            [
                [page, 1251],
                [0x0037001e, "\xcf\xf0\xe8\xe2\xe5\xf2\0"],
            ],
            { people: [[[0x3001001e, "\xc0\xed\xed\xe0"]]] },
        ),
    );
    assert.deepEqual([subject, to[0].name], ["Привет", "Анна"]);
    const html = message([
        [0x3fde0003, 65001],
        [0x10130102, bytesOf("<p>Grüße")],
    ]);
    assert.equal((await readFolder(html)).bodies[0].html, "<p>Grüße");
});

test("who wrote it is known, also where Outlook has only addresses of its own", async () => {
    const own = "/O=COMPANY/OU=EXCHANGE/CN=RECIPIENTS/CN=ANNA";
    const inHouse: Property[] = [
        [0x0c1a001f, "Anna"],
        [0x0c1f001f, own],
    ];
    assert.deepEqual((await readFolder(message(inHouse))).from, [{ name: "Anna", address: "" }]);
    const head: Property = [0x007d001f, "From: Anna Berg <anna@example.com>\r\nReply-To: b@example.com\r\n"];
    const withHead = await readFolder(message([...inHouse, head]));
    assert.deepEqual(withHead.from.map(inFull), ["Anna Berg <anna@example.com>"]);
    assert.deepEqual(withHead.replyTo.map(inFull), ["b@example.com"]);
    const forBoss: Property[] = [
        [0x0042001f, "Boss"],
        [0x0065001f, "boss@example.com"],
        [0x0c1a001f, "Anna"],
        [0x5d01001f, "anna@example.com"],
    ];
    const { from, sender } = await readFolder(message(forBoss));
    assert.deepEqual(
        [from.map(inFull), sender && inFull(sender)],
        [["Boss <boss@example.com>"], "Anna <anna@example.com>"],
    );
});

test("a message without a date has none, whatever stands in its place", async () => {
    // Some programs write the first moment that Windows knows, and Outlook one that is far away.
    for (const moment of [Date.UTC(1601, 0, 1), Date.UTC(4501, 0, 1)]) {
        const { sent } = await readFolder(message([[SUBMITTED, moment]]));
        assert.equal(sent, undefined);
    }
});

test("a contact and a task say what they are, by the numbers that Outlook has for that", async () => {
    const contact: Property[] = [
        [KIND, "IPM.Contact"],
        [0x3001001f, "Anna Berg"],
        [0x3a1c001f, "+1 555 0100"],
        [0x8000001f, "anna@example.com"],
    ];
    const { kind, facts } = await readFolder(message(contact, { named: [[0x00062004, 0x8083]] }));
    assert.equal(kind, "Contact");
    assert.deepEqual(facts, [
        ["Name", "Anna Berg"],
        ["Mail", "anna@example.com"],
        ["Mobile phone", "+1 555 0100"],
    ]);
    const task: Property[] = [
        [KIND, "IPM.Task"],
        [0x80010005, 0.25],
        // Whole days, by a clock in UTC wherever the task is from.
        [0x80020040, Date.UTC(2026, 11, 24)],
        [0x80030040, Date.UTC(2026, 11, 31, 23, 59)],
    ];
    const named = [0x8501, 0x8102, 0x8104, 0x8105].map((id) => [0x00062003, id] as const);
    const about = await readFolder(message(task, { named }));
    assert.equal(about.kind, "Task");
    assert.deepEqual(about.facts, [
        ["Begins", "Dec 24, 2026"],
        ["Due", "Dec 31, 2026"],
        ["Done", "25 percent"],
    ]);
});

test("what is attached can be read again and again, though it fills the message", async () => {
    const plan: [Property[]] = [
        [
            [NAME, "Plan.bin"],
            [DATA, new Uint8Array(300_000)],
        ],
    ];
    const old = message([[SUBJECT, "Old"]], { files: [plan] }, 24);
    const found = await readFolder(message([[SUBJECT, "New"]], { files: [plan, [[[METHOD, 5]], old]] }));
    for (let time = 0; time < 3; time += 1) {
        const inside = await attachedMessage(found, 1);
        for (const { attachments } of [found, inside]) assert.equal((await attachments[0].bytes()).length, 300_000);
        assert.ok((await found.attachments[1].bytes()).length > 300_000);
    }
});

test("a file that isn't in the message says why it can't be opened", async () => {
    const files: [Property[]][] = [
        [
            [
                [NAME, "On the server.docx"],
                [METHOD, 7],
            ],
        ],
        [
            [
                [NAME, "Lost.pdf"],
                [METHOD, 1],
            ],
        ],
    ];
    const { attachments } = await readFolder(message([[SUBJECT, "Links"]], { files }));
    const link = "The message has only a link to it, or it belongs to another program";
    await assert.rejects(attachments[0].bytes(), new Error(link));
    await assert.rejects(attachments[1].bytes(), new Error("It is missing in the message"));
});

test("a message that Outlook has as signed or encrypted keeps its seal when it is written as EML", async () => {
    const files: [Property[]][] = [
        [
            [
                [NAME, "smime.p7m"],
                [DATA, ENCRYPTED_BY_NET],
            ],
        ],
    ];
    const about: Property[] = [
        [KIND, "IPM.Note.SMIME"],
        [SUBJECT, "Secret"],
    ];
    const found = await readFolder(message(about, { files }));
    assert.deepEqual([found.seal, found.bodies], ["encrypted", []]);
    const again = await read(await writeMessage(found));
    assert.deepEqual([again.subject, again.seal], ["Secret", "encrypted"]);

    const text = lines('Content-Type: multipart/signed; boundary="b"', "", "--b", "", "Signed text", "--b--");
    const clear: [Property[]][] = [
        [
            [
                [NAME, "smime.p7m"],
                [DATA, bytesOf(text)],
            ],
        ],
    ];
    const signed = await readFolder(message([[KIND, "IPM.Note.SMIME.MultipartSigned"]], { files: clear }));
    assert.deepEqual([signed.seal, signed.bodies], ["signed", [{ plain: "Signed text" }]]);
});

test("a list knows of a message what it shows without reading its files", async () => {
    const files: [Property[]][] = [
        [
            [
                [NAME, "Large.bin"],
                [DATA, new Uint8Array(2_000_000)],
            ],
        ],
        [
            [
                [NAME, "logo.png"],
                [DATA, new Uint8Array(500_000)],
                [0x37140003, 4],
            ],
        ],
    ];
    const about: Property[] = [
        [SUBJECT, "Offer"],
        [0x0c1a001f, "Anna"],
        [0x0e04001f, "Ben; Carla"],
        [SUBMITTED, SENT],
    ];
    const glint = await desk({ "C:/offer.msg": compound(message(about, { files })) });
    const { Subject, From, To, Sent, Attachments } = await glint.columns("C:/offer.msg");
    assert.deepEqual([Subject, From, To, Sent, Attachments], ["Offer", "Anna", "Ben, Carla", SENT, 1]);
    assert.ok(glint.reads["C:\\offer.msg"] < 200_000);
});

/** Where the directory of a compound file stands. */
const directoryOf = (file: Bytes): number => (viewOf(file).getUint32(48, true) + 1) * 512;

test("chains that go round, and folders that are in themselves, end somewhere", async () => {
    const files: [Property[], Folder?][] = [
        [
            [
                [NAME, "a.bin"],
                [DATA, new Uint8Array(10_000)],
            ],
        ],
        [[[NAME, "Inner"]], message([[SUBJECT, "Inner"]], {}, 24)],
    ];
    const file = compound(message([[SUBJECT, "Outer"]], { files }));
    const directory = directoryOf(file);

    const round = file.slice();
    // The table begins behind the directory. Each sector now stands before itself.
    const table = (viewOf(round).getUint32(76, true) + 1) * 512;
    for (let at = 0; at < 60; at += 1) viewOf(round).setUint32(table + at * 4, at, true);
    await assert.rejects(read(round).then(({ attachments }) => attachments[0].bytes()));

    const nested = file.slice();
    const view = viewOf(nested);
    for (let at = directory; at + 128 <= table; at += 128) {
        // Each folder has the first thing of the whole file in it, and everything has itself beside it.
        if (view.getUint8(at + 66) === 1) view.setUint32(at + 76, 1, true);
        view.setUint32(at + 68, (at - directory) / 128, true);
    }
    const { subject, attachments } = await read(nested);
    assert.equal(subject, "Outer");
    assert.ok(attachments.length <= 2);
    await writeMessage(await read(nested));
});

test("a small file in which hundreds of names are all the same long text doesn't use up the memory", async () => {
    const people = Array.from({ length: 500 }, (): Property[] => [[0x3001001f, "Anna"]]);
    const file = compound(message([[0x1000001f, "x".repeat(200_000)]], { people }));
    const view = viewOf(file);
    for (let at = directoryOf(file); at < file.length && view.getUint8(at + 66) > 0; at += 128) {
        // The long text begins in the first sector. All other streams get its place and its size.
        if (view.getUint8(at + 66) === 2) view.setBigUint64(at + 116, 400_000n << 32n, true);
    }
    await assert.rejects(read(file), new Error("The message is damaged"));
});

test("a file that only begins like a message of Outlook is said to be damaged", async () => {
    const file = compound(message([[SUBJECT, "Offer"]]));
    for (const length of [8, 511, 512, 600]) {
        await assert.rejects(read(file.slice(0, length)), new Error("The message is damaged"));
    }
    const strange = file.slice();
    strange[30] = 40;
    await assert.rejects(read(strange), new Error("The message is damaged"));
});

test("an empty message of Outlook is one without a subject", async () => {
    const { subject, from, bodies, attachments } = await readFolder(folderOf(32, []));
    assert.deepEqual([subject, from, bodies, attachments], ["", [], [], []]);
});
