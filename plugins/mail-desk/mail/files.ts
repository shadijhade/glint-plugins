// What is attached to a message, as files that a person can save and open.

import { isForPerson, type Item, type Place, Refused } from "glint";
import type { Bytes } from "../bytes/bytes.ts";
import { endingOf, fileName } from "../bytes/names.ts";
import { say } from "../words.ts";
import type { Attachment } from "./message.ts";

/** What the file is called that comes of it. Some programs leave out the type, and then Windows can't open it. */
export function nameOf({ name, type }: Attachment): string {
    const ending = `.${endingOf(type)}`;
    const plain = fileName(name, say("Attachment") + ending);
    // What stands behind the last dot of "Offer 24.12" is no type.
    const hasType = /\.(?=[^.]*[a-z])[a-z\d]{1,8}$/i.test(plain);
    return hasType || ending === ".bin" ? plain : plain + ending;
}

/** Whether it is a picture that Glint can show. */
export const isPicture = (file: Attachment): boolean => /\.(png|jpe?g|jfif|gif|webp|bmp|svg)$/i.test(nameOf(file));

const PROGRAM = /\.(appx|bat|cmd|com|cpl|exe|hta|jar|jse?|lnk|msix?|msp|pif|ps1|reg|scr|url|vb[es]?|ws[fh])$/i;

/** Whether it does something on the PC as soon as somebody opens it. Such a file is only saved when somebody ticks it. */
export const isProgram = (file: Attachment): boolean => PROGRAM.test(nameOf(file));

/** What is in the file, or nothing when it can't be read: Outlook keeps only a link to some. */
export async function bytesIn(file: Attachment): Promise<Bytes | undefined> {
    try {
        return await file.bytes();
    } catch (error) {
        if (!isForPerson(error)) throw error;
        return undefined;
    }
}

/** The most usual ones of what Glint lets no plugin write. Windows asks nobody before it starts or loads them. */
const REFUSED = /\.(com|cpl|dll|exe|lnk|pif|scr|url)$/i;

/**
 * Writes its `bytes` to the place that `placeOf` gives, which can make a folder for it. It isn't asked for one where the
 * file with this `name` can't be written anyway. The file is as old as the message, as that doesn't say more, and anybody
 * can have sent it: Windows is to know that.
 */
export async function write(
    bytes: Bytes,
    name: string,
    placeOf: () => Place | Promise<Place>,
    sent: number | undefined,
): Promise<Item> {
    const refused = say("Glint lets no plugin write files of this type");
    if (REFUSED.test(name)) throw new Error(refused);
    const place = await placeOf();
    try {
        return await place.write(bytes, { modified: sent, downloaded: true });
    } catch (error) {
        if (!(error instanceof Refused)) throw error;
        throw new Error(refused, { cause: error });
    }
}
