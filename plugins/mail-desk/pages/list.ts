// The list of the messages in mailboxes and folders: to search it, to read a message from it, and to save some of them.

import { type Column, type MenuEntry, type Page, type Place, type Showing, ui } from "glint";
import { type Entry, MOST_ENTRIES, openEntry } from "../boxes/entries.ts";
import { type Order, select } from "../boxes/select.ts";
import { say } from "../words.ts";
import { type Failures, failuresOn, tick } from "./batch.ts";
import { messageSheet } from "./message.ts";
import { readerOf, type Sheet } from "./reader.ts";
import { MOST_ROWS } from "./rows.ts";
import { openEntries, saveEntries } from "./take-out.ts";

/** How many messages can be opened in the mail program at once. */
const MOST_WINDOWS = 10;

export interface List {
    readonly view: () => Page;
    /** Has the list look for entries that are new. */
    readonly refresh: () => void;
}

/** What the list is of. */
interface Listed {
    readonly title: string;
    readonly entries: readonly Entry[];
    /** What couldn't be read. */
    readonly unread: Failures;
    /** Where the folder goes that messages are saved in. */
    readonly folder: Place;
    /** Whether there is room for more than the most telling columns. */
    readonly isWide: boolean;
    /** Whether the messages can lie in several folders. */
    readonly isFromMany: boolean;
}

export function listOf({ title, entries, unread, folder, isWide, isFromMany }: Listed, showing: Showing): List {
    const unsaved: Failures = [];
    /** They stay ticked while the person looks for others. */
    const picked = new Set<Entry>();
    let words = "";
    let order: Order = "newest";
    let shown = select(entries, words, order, MOST_ROWS);
    /** The message that is read in place of the list. */
    let opened: (() => Sheet) | undefined;

    const refresh = () => void (shown = select(entries, words, order, MOST_ROWS));

    async function read(entry: Entry) {
        const { around, top } = readerOf(entry.item, showing, () => void (opened = undefined));
        around.put(await messageSheet(await openEntry(entry), around));
        opened = top;
    }

    async function save(some: ReadonlySet<Entry>) {
        unsaved.length = 0;
        await saveEntries(some, folder, unsaved, showing);
    }

    const search = () => [
        ui.input(say("Search"), words, {
            id: "words",
            placeholder: say("Name, subject or label"),
            change: (typed) => {
                words = typed;
                refresh();
            },
        }),
        entries.length > MOST_ROWS &&
            ui.choice(say("Order"), order, ordersOf(), {
                id: "order",
                change: (chosen) => {
                    order = chosen;
                    refresh();
                },
            }),
    ];

    /** The menu of a message is for all that are ticked when it is one of them, or else for it alone. */
    const menu = (): MenuEntry<Entry>[] => {
        const isTicked = (entry: Entry) => picked.has(entry);
        const theseWith = (entry: Entry) => (isTicked(entry) ? picked : new Set([entry]));
        return [
            { label: say("Read here"), press: read, icon: "mail-open" },
            {
                label: say("Open in the mail program"),
                press: (entry) => openEntries(theseWith(entry), showing),
                icon: "external-link",
                when: (entry) => theseWith(entry).size <= MOST_WINDOWS,
            },
            {
                label: say("Save {n} messages", { n: picked.size }),
                press: () => save(picked),
                icon: "save",
                when: isTicked,
            },
            {
                label: say("Save {n} messages", { n: 1 }),
                press: (entry) => save(new Set([entry])),
                icon: "save",
                when: (entry) => !isTicked(entry),
            },
            {
                label: say("Show in its folder"),
                press: ({ item }) => showing.reveal(item),
                icon: "folder-input",
                when: () => isFromMany,
            },
        ];
    };

    const buttons = () => {
        const n = picked.size;
        const [first] = picked;
        const reveal = () => showing.reveal(first.item);
        return [
            ui.button(say("Save {n} messages", { n }), () => save(picked), { off: n === 0 }),
            ui.button(say("Open in the mail program"), () => openEntries(picked, showing), {
                off: n === 0 || n > MOST_WINDOWS,
            }),
            isFromMany && ui.button(say("Show in its folder"), reveal, { off: n !== 1 }),
        ];
    };

    const content = () => [
        search(),
        ui.table<Entry>(columnsOf(entries, isWide), shown.rows, {
            id: "messages",
            pick: "many",
            picked,
            change: (now) => tick(picked, shown.rows, now),
            open: read,
            menu: menu(),
            total: shown.count,
        }),
        entries.length >= MOST_ENTRIES &&
            ui.note(say("The list ends at {n} messages, and there are more", { n: MOST_ENTRIES }), "warn"),
        ...buttons(),
        failuresOn([...unread, ...unsaved]),
    ];

    const view = () => {
        const sheet = opened?.();
        return sheet ? ui.page(sheet.title, ...sheet.content()) : ui.page(title, ...content());
    };
    return { view, refresh };
}

const ordersOf = (): { value: Order; label: string }[] => [
    { value: "newest", label: say("Newest first") },
    { value: "oldest", label: say("Oldest first") },
    { value: "largest", label: say("Largest first") },
    { value: "sender", label: say("By sender") },
    { value: "subject", label: say("By subject") },
];

function columnsOf(entries: readonly Entry[], isWide: boolean): Column<Entry>[] {
    const hasLabels = entries.some(({ labels }) => labels);
    // In most mailboxes that is one person, the owner.
    const isToMany = isWide && entries.some(({ to }) => to !== entries[0].to);
    return [
        { title: say("From"), value: "from" },
        { title: say("Subject"), value: ({ subject }) => subject || say("No subject") },
        { title: say("Sent"), value: "sent", kind: "date" },
        { title: say("Attached"), value: ({ files }) => files || undefined, kind: "number" },
        { title: say("Size"), value: "size", kind: "size" },
        ...(isToMany ? [{ title: say("To"), value: "to" } as const] : []),
        ...(hasLabels ? [{ title: say("Labels"), value: "labels" } as const] : []),
    ];
}
