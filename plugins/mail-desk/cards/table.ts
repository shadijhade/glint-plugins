// Writes contacts and events as tables that Excel opens (CSV, RFC 4180).

import { app } from "glint";
import { inFull } from "../mail/people.ts";
import { writePlain } from "../text/plain.ts";
import { say } from "../words.ts";
import type { CalendarEvent, Moment } from "./calendar.ts";
import type { Contact } from "./contacts.ts";
import { dayTimeOf } from "./days.ts";
import { KINDS, nameOf } from "./kinds.ts";
import { inWords } from "./rules.ts";
import { textOf } from "./text.ts";

/** What stands in a row, by the titles of the columns. */
type Row = readonly (readonly [title: string, value: string])[];

export function contactsTable(contacts: readonly Contact[]): string {
    // Asked for once, and not again for each of many thousand contacts.
    const kinds = KINDS.map((kind) => ({ wanted: kind, title: nameOf(kind) }));
    return tableOf(
        contacts.map(({ name, first, last, facts, note }) => [
            [say("Name"), name],
            [say("First name"), first],
            [say("Last name"), last],
            ...kinds.map(({ wanted, title }) => {
                const values = facts.filter(({ kind }) => kind === wanted);
                const all = values.map(({ value, label }) => (label ? `${value} (${label})` : value));
                return [title, all.join(", ")] as const;
            }),
            [say("Note"), note],
        ]),
    );
}

export const eventsTable = (events: readonly CalendarEvent[]): string =>
    tableOf(
        events.map((event) => {
            const { title, begin, end, place, organizer, guests, status, groups, rule } = event;
            return [
                [say("Event"), title],
                [say("Begins"), begin ? clockAt(begin.time, begin) : ""],
                // A day that is the end doesn't belong to the event any more.
                [say("Ends"), end ? clockAt(begin?.isDay ? end.time - 1 : end.time, end) : ""],
                [say("Place"), place],
                [say("Organizer"), organizer ? inFull(organizer) : ""],
                [say("Guests"), guests.map(inFull).join(", ")],
                [say("Status"), status],
                [say("Groups"), groups],
                [say("Text"), writePlain(textOf(event))],
                ...(rule ? inWords(rule, begin && dayTimeOf(begin.clock)) : []),
            ];
        }),
    );

/** "2026-12-24 10:00" by the person's clock, which Excel knows as a date everywhere. */
function clockAt(time: number, { isDay }: Moment): string {
    const local = new Date(time - new Date(time).getTimezoneOffset() * 60_000).toISOString();
    return local.slice(0, isDay ? 10 : 16).replace("T", " ");
}

/** The rows below their titles. A column in which there is nothing is left out. */
function tableOf(rows: readonly Row[]): string {
    const all = new Set(rows.flatMap((row) => row.map(([title]) => title)));
    const used = new Set(rows.flatMap((row) => row.filter(([, value]) => value).map(([title]) => title)));
    const titles = Array.from(all).filter((title) => used.has(title));
    const lines = rows.map((row) => {
        const values = new Map(row);
        return titles.map((title) => values.get(title) ?? "");
    });
    // Excel takes the sign that the person's region doesn't use in numbers, and UTF-8 only with this mark before it.
    const separator = app.decimal === "," ? ";" : ",";
    const table = [titles, ...lines].map((cells) => cells.map(cellOf).join(separator));
    return `\ufeff${table.join("\r\n")}\r\n`;
}

/**
 * What Excel would work out instead of showing it, and nobody knows what a stranger has written there. Phone numbers stay
 * as they are, as "+1 (800) 555-0100": nothing comes of two numbers with only a space or a bracket between them.
 */
const FORMULA = /^(?:[=@\t\r]|[+-](?!\d+(?: ?\(| )\d[\p{L}\d ().,/+-]*$|[\d ]*$))/u;

function cellOf(value: string): string {
    const text = FORMULA.test(value) ? `'${value}` : value;
    return /[",;\r\n]|^\s|\s$/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}
