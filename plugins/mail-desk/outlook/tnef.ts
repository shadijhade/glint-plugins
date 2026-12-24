// Reads "winmail.dat" (MS-OXTNEF). Outlook packs a message and its files into one when it takes somebody for a user of
// Outlook, and nobody else can open that.

import { type Bytes, viewOf } from "../bytes/bytes.ts";
import { textIn, textInPage } from "../bytes/charsets.ts";
import type { Message } from "../mail/message.ts";
import { messageFrom } from "./message.ts";
import {
    type Kept,
    type KeptFile,
    numberAt,
    OF_FILE,
    OF_MESSAGE,
    type Properties,
    upToZero,
    VALUE,
} from "./properties.ts";

const SIGNATURE = 0x223e9f78;

export const isTnef = (bytes: Bytes): boolean => bytes.length > 6 && viewOf(bytes).getUint32(0, true) === SIGNATURE;

/** The message in the bytes, or nothing if they are something else. */
export const readTnef = async (bytes: Bytes): Promise<Message | undefined> =>
    isTnef(bytes) ? messageFrom(keptIn(bytes)) : undefined;

/** The numbers of the parts that a message is packed into. */
const PART = {
    subject: 0x8004,
    text: 0x800c,
    fileBytes: 0x800f,
    fileName: 0x8010,
    file: 0x9002,
    properties: 0x9003,
    people: 0x9004,
    fileProperties: 0x9005,
    page: 0x9007,
};

interface Value {
    readonly type: number;
    readonly bytes: Bytes;
}

/** Values by the numbers of their properties. */
type Values = Map<number, Value>;

function keptIn(packed: Bytes): Kept {
    const own: Values = new Map();
    const files: Values[] = [];
    const names = new Map<string, number>();
    let people: Values[] = [];
    let page = 1252;
    for (const { id, bytes } of partsIn(packed)) {
        // A file begins with a part that says so, and what comes behind belongs to it.
        const file = files.at(-1);
        if (id === PART.file) files.push(new Map());
        else if (id === PART.page) page = takeNumber(cursorIn(bytes));
        else if (id === PART.subject) own.set(OF_MESSAGE.subject, { type: VALUE.oldText, bytes });
        else if (id === PART.text) own.set(OF_MESSAGE.plain, { type: VALUE.oldText, bytes });
        else if (id === PART.fileName) file?.set(OF_FILE.shortName, { type: VALUE.oldText, bytes });
        else if (id === PART.fileBytes) file?.set(OF_FILE.data, { type: VALUE.bytes, bytes });
        else if (id === PART.properties) takeValues(cursorIn(bytes), own, names);
        else if (id === PART.fileProperties && file) takeValues(cursorIn(bytes), file, names);
        else if (id === PART.people) people = rowsIn(cursorIn(bytes), names);
    }
    const fileOf = (values: Values): KeptFile => {
        const data = values.get(OF_FILE.data);
        // Before a message in it there is the name of the way that Outlook opens it.
        const inside = data?.type === VALUE.object ? data.bytes.subarray(16) : undefined;
        const isMessage = inside !== undefined && isTnef(inside);
        return {
            properties: propertiesOf(values, page),
            message: isMessage ? () => Promise.resolve(keptIn(inside)) : undefined,
        };
    };
    return {
        properties: propertiesOf(own, page),
        named: (set, id) => Promise.resolve(names.get(`${set} ${id}`) ?? 0),
        people: () => Promise.resolve(people.map((values) => propertiesOf(values, page))),
        files: () => Promise.resolve(files.map(fileOf)),
    };
}

function propertiesOf(values: Values, page: number): Properties {
    const textOf = ({ type, bytes }: Value): string | undefined => {
        if (type === VALUE.text) return upToZero(textIn(bytes, "utf-16le"));
        return type === VALUE.oldText ? upToZero(textInPage(bytes, page)) : undefined;
    };
    const numberOf = ({ type, bytes }: Value): number | undefined => {
        const whole = new Uint8Array(8);
        whole.set(bytes.subarray(0, 8));
        return numberAt(viewOf(whole), 0, type);
    };
    const readAs = <Kind>(id: number, read: (value: Value) => Kind | undefined): Kind | undefined => {
        const value = values.get(id);
        return value && read(value);
    };
    return {
        text: (id) => Promise.resolve(readAs(id, textOf)),
        bytes: (id) => Promise.resolve(readAs(id, ({ type, bytes }) => (type === VALUE.bytes ? bytes : undefined))),
        number: (id) => readAs(id, numberOf),
        sizeOf: (id) => values.get(id)?.bytes.length ?? 0,
    };
}

/** Each part has its number and its type, its length, its bytes, and their sum. */
function* partsIn(packed: Bytes): Generator<{ id: number; bytes: Bytes }> {
    const view = viewOf(packed);
    let at = 6;
    while (at + 9 <= packed.length) {
        const begin = at + 9;
        const end = begin + view.getUint32(at + 5, true);
        yield { id: view.getUint16(at + 1, true), bytes: packed.subarray(begin, end) };
        at = end + 2;
    }
}

/** Bytes that are read from the start to the end. */
interface Cursor {
    readonly bytes: Bytes;
    at: number;
}

const cursorIn = (bytes: Bytes): Cursor => ({ bytes, at: 0 });

const isAtEnd = ({ bytes, at }: Cursor): boolean => at >= bytes.length;

/** The next bytes. Whatever their `length` is, they take a multiple of four. */
function take(cursor: Cursor, length: number): Bytes {
    const bytes = cursor.bytes.subarray(cursor.at, cursor.at + length);
    cursor.at += Math.ceil(length / 4) * 4;
    return bytes;
}

/** The next number, or 0 at the end. */
function takeNumber(cursor: Cursor): number {
    const bytes = take(cursor, 4);
    return bytes.length === 4 ? viewOf(bytes).getUint32(0, true) : 0;
}

/** With this in its type, a property has a list of values. */
const IS_LIST = 0x1000;

/** Values of these types have a length of their own. */
const LONG = [VALUE.object, VALUE.oldText, VALUE.text, VALUE.bytes];

/** How many bytes the others have. Types that aren't in here have four. */
const SIZES = new Map([
    [VALUE.double, 8],
    [VALUE.price, 8],
    [VALUE.day, 8],
    [VALUE.longer, 8],
    [VALUE.moment, 8],
    [VALUE.guid, 16],
]);

function takeValues(cursor: Cursor, values: Values, names: Map<string, number>): void {
    for (let left = takeNumber(cursor); left > 0 && !isAtEnd(cursor); left -= 1) {
        const about = takeNumber(cursor);
        const id = about >>> 16;
        const type = about & 0xffff & ~IS_LIST;
        if (id >= 0x8000) takeName(cursor, id, names);
        const isLong = LONG.includes(type);
        const count = isLong || (about & IS_LIST) > 0 ? takeNumber(cursor) : 1;
        for (let index = 0; index < count && !isAtEnd(cursor); index += 1) {
            const bytes = take(cursor, isLong ? takeNumber(cursor) : (SIZES.get(type) ?? 4));
            if (index === 0) values.set(id, { type, bytes });
        }
    }
}

/** Properties from 0x8000 on have another number in a set, or a name, which isn't wanted here. */
function takeName(cursor: Cursor, id: number, names: Map<string, number>): void {
    const set = viewOf(take(cursor, 16));
    const isNumber = takeNumber(cursor) === 0;
    const number = takeNumber(cursor);
    if (!isNumber) take(cursor, number);
    else if (set.byteLength === 16) names.set(`${set.getUint32(0, true)} ${number}`, id);
}

function rowsIn(cursor: Cursor, names: Map<string, number>): Values[] {
    const rows: Values[] = [];
    for (let left = takeNumber(cursor); left > 0 && !isAtEnd(cursor); left -= 1) {
        const values: Values = new Map();
        takeValues(cursor, values, names);
        rows.push(values);
    }
    return rows;
}
