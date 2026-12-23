// How a photo was taken, in the words of photographers.

import { format } from "glint";
import type { Answers } from "../photo/answers.ts";
import { apertureOf, apertureText, isoOf, timeOf, timeText } from "../photo/camera.ts";
import { say } from "../words.ts";
import type { Fact } from "./groups.ts";

/** What the numbers stand for that EXIF has for the choices of a camera. What is usual has no word, and isn't shown. */
const CHOICES = {
    program: [
        "",
        "Manual",
        "Program automatic",
        "Aperture priority",
        "Shutter priority",
        "Creative",
        "Action",
        "Portrait",
        "Landscape",
    ],
    mode: ["", "Set by hand", "One of a series"],
    metering: ["", "Average", "Center-weighted", "Spot", "Several spots", "Matrix", "Part of the picture"],
    scene: ["", "Landscape", "Portrait", "Night"],
    light: [
        "",
        "Daylight",
        "Fluorescent lamp",
        "Light bulb",
        "Flash",
        "",
        "",
        "",
        "",
        "Fine weather",
        "Cloudy",
        "Shade",
    ],
    whiteBalance: ["", "Set by hand"],
    contrast: ["", "Low", "High"],
    saturation: ["", "Low", "High"],
    sharpness: ["", "Low", "High"],
};

/** What stands for a distance that has no end. */
const ENDLESS = 0xffffffff;

export async function settingFacts(answers: Answers): Promise<Fact[]> {
    const [time, aperture, iso] = [await timeOf(answers), await apertureOf(answers), await isoOf(answers)];
    const correction = await answers.number("correction");
    const zoom = (await answers.number("zoom")) ?? 1;
    const chosen = async (what: keyof typeof CHOICES) => {
        const word = CHOICES[what][(await answers.number(what)) ?? 0];
        return word && say(word);
    };
    return [
        [say("Exposure time"), time && timeText(time)],
        [say("Aperture"), aperture && apertureText(aperture)],
        [say("ISO"), iso && String(iso)],
        [say("Focal length"), await focalText(answers)],
        [say("Exposure correction"), correction && `${correction > 0 ? "+" : ""}${format.number(correction, 1)} EV`],
        [say("Program"), await chosen("program")],
        [say("Exposure"), await chosen("mode")],
        [say("Metering"), await chosen("metering")],
        [say("Flash"), flashText(await answers.number("flash"))],
        [say("Light"), await chosen("light")],
        [say("White balance"), await chosen("whiteBalance")],
        [say("Scene"), await chosen("scene")],
        [say("Contrast"), await chosen("contrast")],
        [say("Saturation"), await chosen("saturation")],
        [say("Sharpness"), await chosen("sharpness")],
        [say("Distance"), distanceText(await answers.number("distance"))],
        [say("Digital zoom"), zoom > 1 ? `${format.number(zoom, 1)}×` : ""],
        [say("Temperature"), withUnit(await answers.number("temperature"), "°C")],
        [say("Water depth"), withUnit(await answers.number("waterDepth"), "m")],
    ];
}

/** Each bit of the number says something. The first is whether it fired, and the sixth that there is none. */
function flashText(flash: number | undefined): string {
    if (flash === undefined || flash & 32) return "";
    return flash & 1 ? say("Fired") : say("Did not fire");
}

/** The focal length, and the one that shows as much on a camera with a sensor as large as film was. */
async function focalText(answers: Answers): Promise<string> {
    const length = await answers.number("focalLength");
    if (!length) return "";
    const full = await answers.number("focalLengthFull");
    const [n, m] = [format.number(length, 1), format.number(full ?? 0, 0)];
    return full && Math.round(length) !== full ? say("{n} mm (as {m} mm in full frame)", { n, m }) : `${n} mm`;
}

function distanceText(distance: number | undefined): string {
    return distance === ENDLESS ? say("Endless") : withUnit(distance || undefined, "m");
}

const withUnit = (number: number | undefined, unit: string): string =>
    number === undefined ? "" : `${format.number(number, 1)} ${unit}`;
