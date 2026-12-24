// The window becomes the sky of an hour, while the person drags the sun through a day and the moon through its night.

import { app, type Theme, ui } from "glint";
import { dice, newSeed } from "../making/chance.ts";
import { type Moment, nameOf, skyAt, themeAt } from "../making/hour.ts";
import { isSame, sideOf, styleOf } from "../making/theme.ts";
import { say } from "../words.ts";
import { type Choice, windows } from "./of-theme.ts";
import type { Side, Studio } from "./studio.ts";

/** How large the day is drawn, and how far down in it the horizon is. */
const [WIDE, HIGH, HORIZON] = [640, 400, 290];

/** In how many pieces its sky is drawn, from midnight to midnight. */
const PIECES = 160;

/** How high the sun is at noon on the longest day, as a part of the sky. */
const HIGHEST = 0.88;

/** The hours that show a place best by day and by night. */
const [NOON, NIGHT] = [13, 23.5];

/** How many seconds a day takes that goes by. */
const LASTS = 24;

/** A day in the middle of a month, and when the sun rises and sets on it. */
interface Day {
    month: number;
    rises: number;
    sets: number;
}

/** When it gets light or dark in a month, which it does once between two hours. */
function turnsIn(month: number, from: number, to: number): number {
    const { isDark } = skyAt({ hour: from, month });
    let [before, after] = [from, to];
    while (after - before > 0.02) {
        const middle = (before + after) / 2;
        if (skyAt({ hour: middle, month }).isDark === isDark) before = middle;
        else after = middle;
    }
    return after;
}

const dayOf = (month: number): Day => ({ month, rises: turnsIn(month, 0, NOON), sets: turnsIn(month, NOON, 24) });

/** How high the sun is, or the moon while it is dark, as a part of the sky over the horizon. */
function heightAt({ rises, sets }: Day, hour: number): number {
    const isUp = hour >= rises && hour <= sets;
    const long = isUp ? sets - rises : 24 - (sets - rises);
    const since = isUp ? hour - rises : (hour - sets + 24) % 24;
    return Math.sin((Math.PI * since) / long) * HIGHEST * Math.sqrt(long / 16);
}

/** How far the hour is from the left of the picture, where a day goes on as one reads. */
const acrossAt = (hour: number): number => (app.isRightToLeft ? 1 - hour / 24 : hour / 24);

/** How far down the sun or the moon is in the picture then. */
const downAt = (day: Day, hour: number): number => (HORIZON * (1 - heightAt(day, hour))) / HIGH;

/** The sky of a whole day over some hills, with its stars and the way of the sun and the moon. */
function drawn(day: Day): Uint8Array {
    const { month, rises, sets } = day;
    const wide = WIDE / PIECES;
    const skies = Array.from({ length: PIECES }, (_, nth) => {
        const { from, to } = skyAt({ hour: ((nth + 0.5) * 24) / PIECES, month });
        const stops = `<stop stop-color="${from}"/><stop offset=".73" stop-color="${to}"/>`;
        // Each goes on a little under the next one, so that no line is seen between them.
        return (
            `<linearGradient id="s${nth}" x2="0" y2="1">${stops}</linearGradient>` +
            `<path d="M${nth * wide} 0h${wide + 2}v${HIGH}h${-wide - 2}z" fill="url(#s${nth})"/>`
        );
    });
    const throws = dice("stars");
    const stars = Array.from({ length: 130 }, () => {
        const [x, y, r] = [throws.between(0, WIDE), throws.between(0, HORIZON * 0.85), throws.between(0.6, 1.8)];
        const hour = (x / WIDE) * 24;
        const isLight = hour > rises && hour < sets;
        return isLight ? "" : `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(1)}"/>`;
    });
    const way = Array.from({ length: 193 }, (_, nth) => {
        const hour = nth / 8;
        return `${((hour / 24) * WIDE).toFixed(1)} ${(downAt(day, hour) * HIGH).toFixed(1)}`;
    });
    const hills = [
        `M0 ${HORIZON + 4}q80-34 160-10t170-14 150 6 160-16v${HIGH}H0z`,
        `M0 ${HORIZON + 46}q100-34 200-6t210-10 230-6v${HIGH}H0z`,
    ];
    const turned = app.isRightToLeft ? `transform="translate(${WIDE}) scale(-1 1)"` : "";
    const picture =
        `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDE}" height="${HIGH}"><g ${turned}>${skies.join("")}` +
        `<g fill="#fff" opacity=".8">${stars.join("")}</g>` +
        `<path d="M${way.join("L")}" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="2.4" ` +
        `stroke-dasharray=".1 8" stroke-linecap="round"/>` +
        `${hills.map((hill, nth) => `<path d="${hill}" fill="#0b1026" opacity="${nth ? 0.42 : 0.3}"/>`).join("")}</g></svg>`;
    return new TextEncoder().encode(picture);
}

/** The look of a moment. Its other side is the same place by night, or at noon where it is dark. */
function lookAt(moment: Moment, seed: number): Theme {
    const here = themeAt(moment, seed);
    const isDark = here.mode === "dark";
    const there = themeAt({ ...moment, hour: isDark ? NOON : NIGHT }, seed);
    const sideWith = (theme: Theme) => {
        const { scene, weather } = styleOf(theme);
        return { ...sideOf(theme, theme.mode === "dark"), scene, ...(weather ? { weather } : {}) };
    };
    const { scene: _scene, weather: _weather, ...style } = styleOf(here);
    const [light, dark] = (isDark ? [there, here] : [here, there]).map(sideWith);
    return { ...here, name: say(here.name), style: { ...style, light, dark } };
}

/** A seed with another place at that moment than `seed` has, or with another look at least where a month has one place. */
function elsewhere(moment: Moment, seed: number): number {
    const here = themeAt(moment, seed);
    const others = Array.from({ length: 30 }, newSeed);
    return (
        others.find((one) => styleOf(themeAt(moment, one)).scene !== styleOf(here).scene) ??
        others.find((one) => !isSame(themeAt(moment, one), here)) ??
        seed
    );
}

/** The moments of a day that one would call somebody to the window for. */
const bestOf = ({ month, rises, sets }: Day): Moment[] =>
    [rises + 0.4, (rises + sets) / 2 + 0.6, sets - 0.7, sets + 0.3, sets + 1.1, NIGHT].map((hour) => ({ hour, month }));

/** The countries where it is summer in January. */
const SOUTH = /-(AO|AR|AU|BO|BR|BW|CL|LS|MG|MU|MW|MZ|NA|NC|NZ|PE|PY|RE|SZ|UY|ZA|ZM|ZW)$/;

/** The month of the north that is like this one is here, and the other way round. */
const turned = (month: number): number => (SOUTH.test(app.region) ? (month + 6) % 12 : month);

/** The moment that it is. */
function now(): Moment {
    const date = new Date();
    return { hour: date.getHours() + date.getMinutes() / 60, month: turned(date.getMonth()) };
}

/** A day whose hours the window can have. It begins with this hour of this day. */
export function hour({ work, given }: Studio): Side {
    const time = new Intl.DateTimeFormat(app.region, {
        hour: "numeric",
        minute: "2-digit",
        numberingSystem: "latn",
        timeZone: "UTC",
    });
    const inYear = new Intl.DateTimeFormat(app.language, { month: "long", timeZone: "UTC" });
    const months = Array.from({ length: 12 }, (_, month) => inYear.format(Date.UTC(2026, month, 15)));
    /** The moment and the place of each look that the window had from here. So "Undo" brings them back too. */
    const known = new WeakMap<Theme, { moment: Moment; seed: number }>();
    let moment = now();
    let seed = newSeed();
    let day = dayOf(moment.month);
    let picture = drawn(day);
    let best: (Choice & { moment: Moment })[] = [];
    let isNew = true;

    /** Has the window look as the moment does. With `joins` it goes on, as while the sun is dragged. */
    async function wear(at: Partial<Moment> = {}, joins?: string): Promise<void> {
        moment = { ...moment, ...at };
        const theme = lookAt(moment, seed);
        await work.change(theme.name, () => theme, { joins });
        known.set(work.theme, { moment, seed });
    }

    /** Draws the day that the moment is in, and what there is to see on it. */
    function look(): void {
        day = dayOf(moment.month);
        picture = drawn(day);
        best = bestOf(day).map((moment) => {
            const theme = lookAt(moment, seed);
            return { moment, theme, isDark: theme.mode === "dark", title: theme.name };
        });
    }

    async function goBy({ signal }: { signal: AbortSignal }): Promise<void> {
        for (let before = performance.now(); !signal.aborted;) {
            const at = performance.now();
            await wear({ hour: (moment.hour + ((at - before) * 24) / (LASTS * 1000)) % 24 }, "hour");
            before = at;
            given.show();
            await new Promise((done) => setTimeout(done, 30));
        }
    }

    return {
        async opens() {
            ({ moment, seed } = known.get(work.theme) ?? { moment, seed });
            if (isNew) await wear();
            isNew = false;
            look();
        },
        blocks() {
            const clock = time.format(Math.round(moment.hour * 60) * 60_000);
            const { sun } = skyAt(moment);
            return [
                ui.picture(picture, say("The sky of a whole day"), {
                    id: "day",
                    handles: [
                        {
                            across: acrossAt(moment.hour),
                            down: downAt(day, moment.hour),
                            label: clock,
                            color: sun,
                            step: 1 / 96,
                        },
                    ],
                    move: (_, across) =>
                        wear({ hour: Math.min(23.99, 24 * (app.isRightToLeft ? 1 - across : across)) }, "hour"),
                }),
                ui.text(`### ${say("{name}, {time}", { name: say(nameOf(moment)), time: clock })}`),
                ui.slider(months[turned(moment.month)], turned(moment.month) + 1, {
                    id: "month",
                    min: 1,
                    max: 12,
                    change: async (month) => {
                        await wear({ month: turned(month - 1) }, "month");
                        look();
                    },
                }),
                ui.button(say("Play the day"), goBy, { icon: "play" }),
                ui.button(say("Now"), async () => {
                    await wear(now());
                    look();
                }),
                ui.button(say("Another place"), async () => {
                    seed = elsewhere(moment, seed);
                    await wear();
                    look();
                }),
                windows(work, "best", best, ({ moment }) => wear(moment)),
            ];
        },
    };
}
