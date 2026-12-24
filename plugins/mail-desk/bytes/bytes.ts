// Bytes, and what is done with them everywhere here.

export type Bytes = Uint8Array<ArrayBuffer>;

export const NEW_LINE = 10;
export const RETURN = 13;

const LETTERS = new TextEncoder();

/** The bytes of a text in UTF-8. */
export const bytesOf = (text: string): Bytes => LETTERS.encode(text);

export const viewOf = (bytes: Bytes): DataView => new DataView(bytes.buffer, bytes.byteOffset, bytes.length);

export function joined(parts: readonly Bytes[]): Bytes {
    const all = new Uint8Array(parts.reduce((length, part) => length + part.length, 0));
    let at = 0;
    for (const part of parts) {
        all.set(part, at);
        at += part.length;
    }
    return all;
}

/** Whether `part` stands in the `bytes` at that place. */
export function standsAt(bytes: Bytes, part: Bytes, at: number): boolean {
    for (let index = 0; index < part.length; index += 1) if (bytes[at + index] !== part[index]) return false;
    return true;
}

/** Where the line ends that is at `at`, before its line break. */
export function endOfLine(bytes: Bytes, at: number): number {
    const end = bytes.indexOf(NEW_LINE, at);
    if (end < 0) return bytes.length;
    return end > at && bytes[end - 1] === RETURN ? end - 1 : end;
}

/** Where the next line begins, or the end of the bytes. */
export function nextLine(bytes: Bytes, at: number): number {
    const end = bytes.indexOf(NEW_LINE, at);
    return end < 0 ? bytes.length : end + 1;
}

/** How many characters are made of bytes at once. A function can't take many more arguments. */
const AT_ONCE = 8192;

/** The bytes as a text that has a character for each of them, whatever they mean. */
export function characters(bytes: Bytes): string {
    let text = "";
    for (let at = 0; at < bytes.length; at += AT_ONCE) {
        text += Reflect.apply(String.fromCharCode, undefined, bytes.subarray(at, at + AT_ONCE));
    }
    return text;
}

/** The other way round: each character becomes the byte of that number. */
export function fromCharacters(text: string): Bytes {
    const bytes = new Uint8Array(text.length);
    for (let at = 0; at < text.length; at += 1) bytes[at] = text.charCodeAt(at);
    return bytes;
}

/** The same text by itself. One that was cut out of a longer text keeps all of that in memory. */
export const own = (text: string): string => (text.length < 13 ? text : ` ${text}`.slice(1));
