// The properties that Outlook keeps for a message, for each person in it and for each of its files (MS-OXPROPS). Each of
// them has a number.

import type { Bytes } from "../bytes/bytes.ts";

export interface Properties {
    readonly text: (id: number) => Promise<string | undefined>;
    readonly bytes: (id: number) => Promise<Bytes | undefined>;
    /** A number, or a moment in milliseconds since 1970, or 1 and 0 for yes and no. */
    readonly number: (id: number) => number | undefined;
    /** How many bytes there are in a property. */
    readonly sizeOf: (id: number) => number;
}

/** A message with all that belongs to it. */
export interface Kept {
    readonly properties: Properties;
    /** The number here of a property that is known by another one in a `set`, as those of appointments. It can be 0. */
    readonly named: (set: number, id: number) => Promise<number>;
    readonly people: () => Promise<readonly Properties[]>;
    readonly files: () => Promise<readonly KeptFile[]>;
}

export interface KeptFile {
    readonly properties: Properties;
    /** What it has if it is a message itself. */
    readonly message?: () => Promise<Kept>;
}

/** The kinds of values that stand behind a property. */
export const VALUE = {
    short: 0x0002,
    long: 0x0003,
    double: 0x0005,
    price: 0x0006,
    day: 0x0007,
    yesOrNo: 0x000b,
    object: 0x000d,
    longer: 0x0014,
    /** In the code page of the message. */
    oldText: 0x001e,
    text: 0x001f,
    moment: 0x0040,
    guid: 0x0048,
    bytes: 0x0102,
};

export const OF_MESSAGE = {
    kind: 0x001a,
    subject: 0x0037,
    submitted: 0x0039,
    writtenBy: 0x0042,
    writtenByAddress: 0x0065,
    head: 0x007d,
    sentBy: 0x0c1a,
    sentByAddress: 0x0c1f,
    to: 0x0e04,
    delivered: 0x0e06,
    plain: 0x1000,
    rich: 0x1009,
    html: 0x1013,
    webPage: 0x3fde,
    page: 0x3ffd,
    sentByMail: 0x5d01,
    writtenByMail: 0x5d02,
};

export const OF_PERSON = {
    role: 0x0c15,
    name: 0x3001,
    address: 0x3003,
    mail: 0x39fe,
};

export const OF_FILE = {
    size: 0x0e20,
    name: 0x3001,
    data: 0x3701,
    shortName: 0x3704,
    method: 0x3705,
    longName: 0x3707,
    type: 0x370e,
    id: 0x3712,
    location: 0x3713,
    flags: 0x3714,
    isHidden: 0x7ffe,
};

/** The value of this `type` that stands in 8 bytes at `at`, if it is one that fits in there. */
export function numberAt(view: DataView, at: number, type: number): number | undefined {
    if (type === VALUE.short) return view.getInt16(at, true);
    if (type === VALUE.long) return view.getInt32(at, true);
    if (type === VALUE.yesOrNo) return Math.min(view.getUint16(at, true), 1);
    if (type === VALUE.double) return view.getFloat64(at, true);
    if (type === VALUE.longer) return Number(view.getBigInt64(at, true));
    return type === VALUE.moment ? momentOf(view.getBigUint64(at, true)) : undefined;
}

/** For no moment, some programs write the first one that there is, and Outlook has one in 4501. */
const NEVER = Date.UTC(4500, 0, 1);

/** Moments are counted in tenths of a microsecond since 1601. */
function momentOf(ticks: bigint): number | undefined {
    const time = Number(ticks / 10_000n) - 11_644_473_600_000;
    return ticks > 0n && time < NEVER ? time : undefined;
}

/** A text up to the first zero in it. */
export function upToZero(text: string): string {
    const end = text.indexOf("\0");
    return end < 0 ? text : text.slice(0, end);
}
