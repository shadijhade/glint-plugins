import assert from "node:assert/strict";
import { test } from "node:test";
import { bytesOf } from "../bytes/bytes.ts";
import { type Calendar, calendarIn, type CalendarEvent } from "../cards/calendar.ts";
import { dayTimeOf } from "../cards/days.ts";
import { inWords } from "../cards/rules.ts";
import { eventsTable } from "../cards/table.ts";
import { textOf } from "../cards/text.ts";
import { inFull } from "../mail/people.ts";
import { desk, lines, markdown } from "./making.ts";

/** Reads a calendar. Some of its texts are in the person's language. */
async function read(...inside: readonly string[]): Promise<Calendar> {
    await desk();
    return calendarIn(bytesOf(lines("BEGIN:VCALENDAR", ...inside, "END:VCALENDAR", "")));
}

const event = (...inside: readonly string[]): string => lines("BEGIN:VEVENT", ...inside, "END:VEVENT");

const readEvent = async (...inside: readonly string[]): Promise<CalendarEvent> =>
    (await read(event(...inside))).events[0];

/** When something begins, as a text that is the same on each PC. */
async function beginOf(line: string, ...others: readonly string[]): Promise<string | undefined> {
    const { events } = await read(...others, event(line));
    return events[0].begin && new Date(events[0].begin.time).toISOString();
}

test("a time is right wherever the event is, whoever named the time zone there, in summer and in winter", async () => {
    assert.equal(await beginOf("DTSTART:20261224T101112Z"), "2026-12-24T10:11:12.000Z");
    const zones = [
        "Europe/Berlin",
        "W. Europe Standard Time",
        '"/mozilla.org/20050126_1/Europe/Berlin"',
        "/freeassociation.sourceforge.net/Europe/Berlin",
    ];
    for (const zone of zones) {
        assert.equal(await beginOf(`DTSTART;TZID=${zone}:20261224T101112`), "2026-12-24T09:11:12.000Z", zone);
        assert.equal(await beginOf(`DTSTART;TZID=${zone}:20260724T101112`), "2026-07-24T08:11:12.000Z", zone);
    }
    // Between two and three o'clock there was nothing on that night.
    assert.equal(await beginOf("DTSTART;TZID=Europe/Berlin:20260329T023000"), "2026-03-29T01:30:00.000Z");
});

/** A zone as somebody made it in Outlook: UTC-3:30, and UTC-2:30 from April to October. */
const OWN_ZONE = [
    "BEGIN:VTIMEZONE",
    "TZID:Customized Time Zone",
    "BEGIN:STANDARD",
    "DTSTART:16010101T020000",
    "TZOFFSETFROM:-0230",
    "TZOFFSETTO:-0330",
    "RRULE:FREQ=YEARLY;BYDAY=-1SU;BYMONTH=10",
    "END:STANDARD",
    "BEGIN:DAYLIGHT",
    "DTSTART:16010101T020000",
    "TZOFFSETFROM:-0330",
    "TZOFFSETTO:-0230",
    "RRULE:FREQ=YEARLY;BYDAY=1SU;BYMONTH=4",
    "END:DAYLIGHT",
    "END:VTIMEZONE",
];

test("a time zone that only the file knows goes by its rules there", async () => {
    const at = (clock: string) => beginOf(`DTSTART;TZID=Customized Time Zone:${clock}`, ...OWN_ZONE);
    assert.equal(await at("20260115T100000"), "2026-01-15T13:30:00.000Z");
    assert.equal(await at("20260405T015900"), "2026-04-05T05:29:00.000Z");
    assert.equal(await at("20260405T030000"), "2026-04-05T05:30:00.000Z");
    assert.equal(await at("20261025T030000"), "2026-10-25T06:30:00.000Z");
});

/** How the clocks of a zone are changed, by the parts of its rule and from its first day on. */
const change = (kind: "STANDARD" | "DAYLIGHT", first: string, offset: string, rule: string): string =>
    lines(
        `BEGIN:${kind}`,
        `DTSTART:${first}T020000`,
        `TZOFFSETTO:${offset}`,
        `RRULE:FREQ=YEARLY;${rule}`,
        `END:${kind}`,
    );

const zone = (name: string, ...changes: readonly string[]): string =>
    lines("BEGIN:VTIMEZONE", `TZID:${name}`, ...changes, "END:VTIMEZONE");

test("a time zone that only the file knows can have other rules now than it had before, or none any more", async () => {
    // In the East of the United States, summer begins earlier and ends later since 2007.
    const office = zone(
        "Office",
        change("DAYLIGHT", "19870405", "-0400", "BYMONTH=4;BYDAY=1SU;UNTIL=20060402T070000Z"),
        change("STANDARD", "19671029", "-0500", "BYMONTH=10;BYDAY=-1SU;UNTIL=20061029T060000Z"),
        change("DAYLIGHT", "20070311", "-0400", "BYMONTH=3;BYDAY=2SU"),
        change("STANDARD", "20071104", "-0500", "BYMONTH=11;BYDAY=1SU"),
    );
    const inOffice = (clock: string) => beginOf(`DTSTART;TZID=Office:${clock}`, office);
    assert.equal(await inOffice("20060403T100000"), "2006-04-03T14:00:00.000Z");
    assert.equal(await inOffice("20061030T100000"), "2006-10-30T15:00:00.000Z");
    assert.equal(await inOffice("20261028T100000"), "2026-10-28T14:00:00.000Z");
    assert.equal(await inOffice("20261102T100000"), "2026-11-02T15:00:00.000Z");

    // The clocks there were changed for the last time in 2010. An end can be written in several ways.
    for (const [summer, winter] of [
        ["UNTIL=20100327T230000Z", "UNTIL=20101030T230000Z"],
        ["UNTIL=20100328", "UNTIL=20110101"],
        ["COUNT=18", "COUNT=18"],
    ]) {
        const plant = zone(
            "Plant",
            change("DAYLIGHT", "19930328", "+0400", `BYMONTH=3;BYDAY=-1SU;${summer}`),
            change("STANDARD", "19931031", "+0300", `BYMONTH=10;BYDAY=-1SU;${winter}`),
        );
        const inPlant = (clock: string) => beginOf(`DTSTART;TZID=Plant:${clock}`, plant);
        assert.equal(await inPlant("20100715T100000"), "2010-07-15T06:00:00.000Z", summer);
        assert.equal(await inPlant("20110715T100000"), "2011-07-15T07:00:00.000Z", winter);
        assert.equal(await inPlant("20260715T100000"), "2026-07-15T07:00:00.000Z", winter);
    }
});

test("a time in a zone that nobody knows is shown as it is written, and that is said", async () => {
    const time = new Date(2026, 11, 24, 10, 11, 12).getTime();
    // "ART" is one that only some parts of JavaScript know.
    for (const zone of ["Moon", "ART", "/a/b/c/d"]) {
        const { begin } = await readEvent(`DTSTART;TZID=${zone}:20261224T101112`);
        assert.deepEqual([begin?.time, begin?.zone, begin?.isSure], [time, zone, false]);
    }
    const { begin } = await readEvent("DTSTART:20261224T101112");
    assert.deepEqual([begin?.time, begin?.zone, begin?.isSure], [time, "", true]);
});

test("a whole day begins when it does for the person, and an event ends after as long as it lasts", async () => {
    const day = await readEvent("DTSTART;VALUE=DATE:20261224", "DTEND;VALUE=DATE:20261227");
    assert.deepEqual([day.begin?.time, day.begin?.isDay], [new Date(2026, 11, 24).getTime(), true]);
    assert.equal(day.end?.time, new Date(2026, 11, 27).getTime());
    const lengths = { PT1H30M: 90, P1D: 1440, P2W: 20_160, "+P1DT1H": 1500, PT0S: 0 };
    for (const [duration, minutes] of Object.entries(lengths)) {
        const { begin, end } = await readEvent("DTSTART:20261224T100000Z", `DURATION:${duration}`);
        assert.equal(Number(end?.time) - Number(begin?.time), minutes * 60_000, duration);
    }
    assert.equal((await readEvent("DTSTART:20261224T100000Z", "DURATION:long")).end, undefined);
});

test("an invitation has its people and what they said to it", async () => {
    const { method, events } = await read(
        "METHOD:REQUEST",
        event(
            "SUMMARY:Roof\\, and more",
            "LOCATION:Room 5\\nBerlin",
            "STATUS:TENTATIVE",
            "ORGANIZER;CN=Anna Berg:MAILTO:anna@example.com",
            'ATTENDEE;PARTSTAT=ACCEPTED;CN="Lind, Per":mailto:per@example.com',
            "ATTENDEE;PARTSTAT=DECLINED;CN=ben@example.com:mailto:ben@example.com",
            "ATTENDEE;PARTSTAT=NEEDS-ACTION:mailto:carla@example.com",
            "ATTENDEE;PARTSTAT=;CN=:mailto:dora@example.com",
        ),
    );
    const { title, place, status, organizer, guests } = events[0];
    assert.deepEqual([method, title, place, status], ["REQUEST", "Roof, and more", "Room 5 Berlin", "Not sure yet"]);
    assert.equal(organizer && inFull(organizer), "Anna Berg <anna@example.com>");
    assert.deepEqual(
        guests.map((guest) => [inFull(guest), guest.answer]),
        [
            ["Lind, Per <per@example.com>", "Comes"],
            ["ben@example.com", "Doesn't come"],
            ["carla@example.com", ""],
            ["dora@example.com", ""],
        ],
    );
});

test("an event that comes again says how, and on which days it doesn't", async () => {
    const { rule, without, also, insteadOf } = await readEvent(
        "DTSTART:20261224T100000Z",
        "RRULE:FREQ=WEEKLY",
        "EXDATE:20261231T100000Z,20270107T100000Z",
        "EXDATE:20270114T100000Z",
        "RDATE;VALUE=PERIOD:20270115T100000Z/PT1H",
        "RECURRENCE-ID:20270121T100000Z",
    );
    assert.equal(rule?.each, "WEEKLY");
    const daysOf = (moments: typeof without) => moments.map(({ time }) => new Date(time).toISOString().slice(0, 10));
    assert.deepEqual(daysOf(without), ["2026-12-31", "2027-01-07", "2027-01-14"]);
    assert.deepEqual(daysOf(also), ["2027-01-15"]);
    assert.deepEqual(daysOf(insteadOf ? [insteadOf] : []), ["2027-01-21"]);
});

test("a rule is told in words", async () => {
    const wordsOf = async (rule: string) => {
        const { rule: found, begin } = await readEvent("DTSTART:20261224T100000Z", `RRULE:${rule}`);
        return inWords(found ?? assert.fail(), begin && dayTimeOf(begin.clock))
            .filter(([, value]) => value)
            .map((words) => words.join(" "));
    };
    assert.deepEqual(await wordsOf("FREQ=DAILY;COUNT=10"), ["Repeats Every day", "Times 10"]);
    assert.deepEqual(await wordsOf("FREQ=WEEKLY"), ["Repeats Every week", "On Thursday"]);
    assert.deepEqual(await wordsOf("FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE,FR;WKST=SU"), [
        "Repeats Every 2 weeks",
        "On Monday, Wednesday, and Friday",
    ]);
    assert.deepEqual(await wordsOf("FREQ=MONTHLY"), ["Repeats Every month", "On day 24 of the month"]);
    assert.deepEqual(await wordsOf("FREQ=MONTHLY;BYDAY=2TU"), ["Repeats Every month", "On the second Tuesday"]);
    assert.deepEqual(await wordsOf("FREQ=MONTHLY;BYDAY=FR;BYSETPOS=-1"), ["Repeats Every month", "On the last Friday"]);
    assert.deepEqual(await wordsOf("FREQ=MONTHLY;BYMONTHDAY=1,-1,-3"), [
        "Repeats Every month",
        "On day 1 of the month, the last day of the month, and 2 days before the end of the month",
    ]);
    assert.deepEqual(await wordsOf("FREQ=YEARLY;INTERVAL=4"), ["Repeats Every 4 years", "On December 24"]);
    assert.deepEqual(await wordsOf("FREQ=YEARLY;BYMONTH=3,10;BYDAY=-1SU;UNTIL=20301231"), [
        "Repeats Every year",
        "On the last Sunday",
        "In March and October",
        "Until Dec 31, 2030",
    ]);
    assert.deepEqual(await wordsOf("FREQ=HOURLY"), ["Repeats Several times a day"]);
});

test("the last events of a calendar stand first, and tasks and notes among them", async () => {
    const { name, events } = await read(
        "X-WR-CALNAME:Work",
        event("SUMMARY:Old", "DTSTART:20250101T100000Z"),
        lines("BEGIN:VTODO", "SUMMARY:Due", "DUE:20260101T100000Z", "STATUS:COMPLETED", "END:VTODO"),
        lines("BEGIN:VJOURNAL", "SUMMARY:Undated", "END:VJOURNAL"),
        event("SUMMARY:New", "DTSTART:20270101T100000Z", "BEGIN:VALARM", "DESCRIPTION:x", "END:VALARM"),
    );
    assert.equal(name, "Work");
    assert.deepEqual(
        events.map(({ kind, title, status, text }) => [kind, title, status, text]),
        [
            ["event", "New", "", ""],
            ["task", "Due", "Done", ""],
            ["event", "Old", "", ""],
            ["note", "Undated", "", ""],
        ],
    );
});

test("what comes next stands first, then what repeats, and then what is over", async () => {
    const DAILY = "DTSTART:20190101T100000Z";
    const calendar = lines(
        "BEGIN:VCALENDAR",
        event("SUMMARY:Last year", "DTSTART:20250101T100000Z"),
        event("SUMMARY:Long ago", "DTSTART;VALUE=DATE:20180101"),
        event("SUMMARY:Far off", "DTSTART:20990101T100000Z", "RRULE:FREQ=DAILY"),
        event("SUMMARY:Sooner", "DTSTART;VALUE=DATE:20980101"),
        event("SUMMARY:Under way", DAILY, "DTEND:20980101T100000Z"),
        event("SUMMARY:For ever", DAILY, "RRULE:FREQ=DAILY"),
        event("SUMMARY:Each of many years", DAILY, "RRULE:FREQ=YEARLY;COUNT=70"),
        event("SUMMARY:Until then", DAILY, "RRULE:FREQ=WEEKLY;UNTIL=20200101T100000Z"),
        event("SUMMARY:Three times", DAILY, "RRULE:FREQ=MONTHLY;INTERVAL=2;COUNT=3"),
        event("SUMMARY:Some time"),
        "END:VCALENDAR",
        "",
    );
    const glint = await desk({ "C:\\Work.ics": calendar });
    const page = await glint.preview("Calendar", "C:\\Work.ics");
    const { rows } = page;
    const { groups } = page.blocks.find(({ table }) => table).table;
    const titles = rows.map(([title]: string[]) => title);
    const parts = groups.map(([from, title]: [number, string], at: number) => [
        title,
        titles.slice(from, groups[at + 1]?.[0]),
    ]);
    assert.deepEqual(parts, [
        ["To come", ["Under way", "Sooner", "Far off"]],
        ["Repeating", ["For ever", "Each of many years"]],
        ["Past", ["Last year", "Until then", "Three times", "Long ago"]],
        ["Without a date", ["Some time"]],
    ]);
});

test("the text of an event is read as HTML where Google wrote it so, and else as it is", async () => {
    const show = async (...inside: string[]) => markdown(textOf(await readEvent(...inside)));
    assert.equal(await show("DESCRIPTION:<b>Bring</b><br>the plans"), "**Bring**\\\nthe plans");
    assert.equal(await show("DESCRIPTION:<i>One</i>\\ntwo"), "*One*\\\ntwo");
    assert.equal(await show("DESCRIPTION:1 < 2 and b > a\\n*x*"), "1 \\< 2 and b \\> a\\\n\\*x\\*");
    assert.equal(
        await show(
            "DESCRIPTION:Hi",
            "URL:https://a.b/",
            "ATTACH:https://a.b/",
            "ATTACH:file:///c:/a",
            "ATTACH;ENCODING=BASE64:AA==",
        ),
        "Hi\n\n[https\\:\\/\\/a\\.b\\/](<https://a.b/>)",
    );
});

test("a table of events has their times as Excel knows them", async () => {
    const { events } = await read(
        event("SUMMARY:Holiday", "DTSTART;VALUE=DATE:20261224", "DTEND;VALUE=DATE:20261227"),
        event(
            "SUMMARY:Call",
            "DTSTART:20261223T101500",
            "DTEND:20261223T113000",
            "DESCRIPTION:<b>Hi</b>",
            "RRULE:FREQ=DAILY",
        ),
    );
    const expected = [
        "\ufeffEvent,Begins,Ends,Text,Repeats",
        "Holiday,2026-12-24,2026-12-26,,",
        "Call,2026-12-23 10:15,2026-12-23 11:30,Hi,Every day",
        "",
    ];
    assert.equal(eventsTable(events), expected.join("\r\n"));
});

test("dates that there can't be are none, whatever else the event says", async () => {
    for (const value of ["20261324", "00000000", "2026", "tomorrow", "20261224T99", ""]) {
        const { title, begin } = await readEvent("SUMMARY:x", `DTSTART:${value}`);
        assert.equal(title, "x");
        assert.ok(begin === undefined || Number.isFinite(begin.time), value);
    }
});
