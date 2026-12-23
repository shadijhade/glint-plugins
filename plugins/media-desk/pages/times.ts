// Moments of a video as the person reads and types them: "1:02.5".

import { app } from "glint";
import { say } from "../words.ts";

/** A moment, as exact as it is: "1:02.5", or "1:00:02" once there are hours. */
export function timeText(second: number): string {
    const all = Math.round(second * 1_000);
    const two = (number: number) => String(number).padStart(2, "0");
    const [hours, minutes, seconds] = [
        Math.floor(all / 3_600_000),
        Math.floor(all / 60_000) % 60,
        Math.floor(all / 1_000) % 60,
    ];
    const clock = hours > 0 ? `${hours}:${two(minutes)}:${two(seconds)}` : `${minutes}:${two(seconds)}`;
    const part = String(all % 1_000)
        .padStart(3, "0")
        .replace(/0+$/, "");
    return part ? clock + app.decimal + part : clock;
}

/** The second that somebody typed: "1:02.5", "62.5" or "0:01:02,5". */
export function secondIn(text: string): number {
    const [, hours, minutes, seconds] = /^(?:(?:(\d+):)?(\d+):)?(\d+(?:[.,]\d*)?)$/.exec(text.trim()) ?? [];
    if (!seconds) throw new Error(say("“{text}” is no time. One looks like {time}", { text, time: timeText(62.5) }));
    return Number(hours ?? 0) * 3_600 + Number(minutes ?? 0) * 60 + Number(seconds.replace(",", "."));
}
