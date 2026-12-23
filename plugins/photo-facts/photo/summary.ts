// The few facts that photos are listed, compared and sorted by.

import type { Item } from "glint";
import { answersOf, type Answers } from "./answers.ts";
import { cameraOf, exposureOf, lensOf } from "./camera.ts";
import type { Found, Size } from "./found.ts";
import { lookOf, photoIn } from "./photo.ts";
import { placeOf, type Place } from "./place.ts";
import { clockTimeIn, type ClockTime } from "./when.ts";

/** A text is empty, and all else isn't there, when the photo doesn't say it. */
export interface Summary {
    readonly taken?: ClockTime;
    readonly camera: string;
    readonly lens: string;
    readonly exposure: string;
    /** How large the picture is when it stands upright. */
    readonly size?: Size;
    readonly place?: Place;
}

/**
 * Reads these facts. There are none when it isn't a photo. When it `isQuick`, it looks only at what stands before the
 * picture, and that is nearly always all.
 */
export async function summaryOf(item: Item, isQuick = false): Promise<Summary | undefined> {
    const photo = await photoIn(item, isQuick);
    if (!photo) return undefined;
    const answers = await answersOf(photo);
    return {
        taken: await takenOf(answers),
        camera: await cameraOf(answers),
        lens: await lensOf(photo, answers),
        exposure: await exposureOf(answers),
        size: await uprightSize(photo),
        place: await placeOf(photo, answers.properties),
    };
}

/** When the photo was taken: the first time that is one, with the part of the second that EXIF has in another entry. */
export async function takenOf(answers: Answers): Promise<ClockTime | undefined> {
    const texts = [...(await answers.texts("taken")), ...(await answers.texts("digitized")), answers.created];
    const time = texts.map(clockTimeIn).find((time) => time !== undefined);
    const part = Number(`0.${await answers.text("takenPart")}`) * 1000;
    return time !== undefined && time % 1000 === 0 && part < 1000 ? time + Math.floor(part) : time;
}

/** The size of the picture as it is seen. Half of all ways to turn it swap its width with its height. */
export async function uprightSize(photo: Found): Promise<Size | undefined> {
    const { size, isOnItsSide = (await lookOf(photo)).orientation > 4 } = photo;
    return size && isOnItsSide ? { width: size.height, height: size.width } : size;
}
