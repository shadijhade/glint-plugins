// All looks that there were. One goes through them as through a film, has any of them again, keeps the best, and sees any
// two beside each other.

import { app, type Content, format, looks, ui } from "glint";
import type { Moment } from "../making/history.ts";
import { barAt, ribbonOf } from "../making/ribbon.ts";
import { say } from "../words.ts";
import { alone } from "./alone.ts";
import { bytesOf } from "./shelf.ts";
import type { Side, Studio } from "./studio.ts";

/** How many looks there are to see at first, and how many more each time. */
const MANY = 12;

/** How many bytes they can have together: a page has 8 MB at most, and those that are compared are on it once more. */
const MOST = 6 << 20;

export function steps({ work }: Studio): Side {
    const time = new Intl.DateTimeFormat(app.locale, { hour: "numeric", minute: "2-digit", numberingSystem: "latn" });
    const encoder = new TextEncoder();
    /** The one that the others are compared with: the first, as long as the person takes no other. */
    let base = work.first.id;
    let many = MANY;

    const seen = ({ theme, isDark }: Moment) => looks.picture(theme, { isDark });

    const withId = (id: number | undefined): Moment | undefined =>
        work.history.moments.find((moment) => moment.id === id);

    /** When a look was there. For one of today that is only the time. */
    function whenWas({ at }: Moment): string {
        const isOfToday = new Date(at).toDateString() === new Date().toDateString();
        return isOfToday ? time.format(at) : format.date(at);
    }

    /** The two looks beside each other, and what they are. */
    function comparing(now: Moment): Content {
        const was = withId(base) ?? work.first;
        if (was === now) {
            return [ui.picture(seen(now), now.label), ui.text(say("Choose another look to see it beside this one"))];
        }
        // Two of the same name are told apart by when they were there.
        const [one, other] = [was, now].map((one) => (was.label === now.label ? whenWas(one) : one.label));
        const words = say("From “{one}” to “{other}”", { one, other });
        return [ui.compare(seen(was), seen(now), words), ui.plain(words)];
    }

    /** The ribbon: who draws over it goes through all looks. */
    function ribbon(): Content {
        const { moments, here } = work.history;
        const drawn = encoder.encode(ribbonOf(moments, here, work.seen, app.isRightToLeft));
        return ui.picture(drawn, say("All looks in a row"), {
            id: "ribbon",
            async draw(line) {
                const [across] = line.at(-1) ?? [];
                if (across === undefined) return;
                const { id } = moments[barAt(across, moments.length, app.isRightToLeft)];
                if (id !== work.history.here) await work.goTo(id);
            },
        });
    }

    /** When a look was there, and which it was made from where that isn't the one before it. */
    function detailOf(moment: Moment, before: Moment | undefined): string {
        const parent = withId(moment.from);
        if (!parent || parent === before) return whenWas(moment);
        return say("{time}, from “{name}”", { time: whenWas(moment), name: parent.label });
    }

    function tiles(id: string, moments: readonly Moment[], now: Moment): Content {
        const all = work.history.moments;
        return ui.tiles(moments, {
            id,
            size: "medium",
            pick: "one",
            picked: [now],
            picture: seen,
            title: ({ label }) => label,
            detail: (moment) => detailOf(moment, all[all.indexOf(moment) - 1]),
            change: ([moment]) => work.goTo(moment?.id),
            menu: [
                {
                    label: say("Keep it"),
                    icon: "pin",
                    press: ({ id }) => work.keep(id, true),
                    when: ({ isKept }) => !isKept,
                },
                {
                    label: say("No longer keep it"),
                    icon: "pin-off",
                    press: ({ id }) => work.keep(id, false),
                    when: ({ isKept }) => isKept,
                },
                {
                    label: say("Compare others with it"),
                    icon: "columns-2",
                    press: ({ id }) => void (base = id),
                    when: ({ id }) => id !== base,
                },
                ...alone(work, ({ theme }: Moment) => theme),
            ],
        });
    }

    return {
        blocks() {
            const all = work.history.moments.toReversed();
            const now = withId(work.history.here) ?? work.first;
            if (all.length === 1) {
                return [
                    ui.picture(seen(now), now.label),
                    ui.text(say("Every look you try is kept here, so you can come back to it")),
                ];
            }
            const [kept, others] = [all.filter(({ isKept }) => isKept), all.filter(({ isKept }) => !isKept)];
            let left = MOST;
            const fits = (moment: Moment) => (left -= bytesOf(moment)) >= 0;
            const [best, latest] = [kept.filter(fits), others.slice(0, many).filter(fits)];
            return [
                comparing(now),
                ribbon(),
                ui.button(now.isKept ? say("Kept") : say("Keep it"), () => work.keep(now.id, !now.isKept), {
                    icon: now.isKept ? "check" : "pin",
                }),
                ui.button(say("Compare others with it"), () => void (base = now.id), {
                    icon: "columns-2",
                    off: base === now.id,
                }),
                kept.length > 0 && [ui.text(`### ${say("Kept")}`), tiles("kept", best, now)],
                kept.length > 0 && others.length > 0 && ui.text(`### ${say("All others")}`),
                tiles("steps", latest, now),
                others.length > many &&
                    latest.length === many && [
                        ui.button(say("Earlier ones"), () => void (many += MANY), { icon: "chevron-down" }),
                        ui.text(say("After 100 looks the oldest ones go, but never the first one or those you keep")),
                    ],
            ];
        },
    };
}
