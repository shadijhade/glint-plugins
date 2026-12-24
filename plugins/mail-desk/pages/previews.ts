// The previews of single messages, contacts and calendars.

import { type Item, type Look, ui, type View } from "glint";
import { openMessage } from "../mail/open.ts";
import { calendarSheet } from "./calendar.ts";
import { contactsSheet } from "./contacts.ts";
import { messageSheet } from "./message.ts";
import { type Around, readerOf, type Sheet } from "./reader.ts";

const previewOf =
    (sheetOf: (item: Item, around: Around) => Promise<Sheet>) =>
    async (look: Look): Promise<View> => {
        const { around, top } = readerOf(look.item, look);
        around.put(await sheetOf(look.item, around));
        return () => {
            const { title, content } = top();
            return ui.page(title, ...content());
        };
    };

export const message = previewOf(async (item, around) => messageSheet(await openMessage(item), around));

export const contacts = previewOf(async (item, around) => contactsSheet(await item.bytes(), item.stem, around));

export const calendar = previewOf(async (item, around) => calendarSheet(await item.bytes(), item.stem, around));
