// The places in the sidebar as Glint draws them itself: gray things, each with one part in its own color.

import { type Look, painted } from "../../poster/look.ts";
import { jewelOf } from "./hues.ts";

/** What they are painted with. */
interface Paints {
    /** The body of a thing, what is behind it, its edge, and small lines on it. */
    readonly body: string;
    readonly back: string;
    readonly rim: string;
    readonly detail: string;
    /** What stands out most: a letter, or the hands of a clock. */
    readonly bright: string;
    /** The ground that shows through. */
    readonly hole: string;
    /** The one part in color. */
    readonly jewel: string;
}

const edge = (color: string, wide = 1.25): string =>
    `stroke="${color}" stroke-width="${wide}" stroke-linecap="round" stroke-linejoin="round"`;
const line = (way: string, color: string, wide: number): string =>
    `<path d="${way}" fill="none" ${edge(color, wide)}/>`;

const PLACES: Readonly<Record<string, (paints: Paints) => string>> = {
    recent: ({ body, rim, jewel, bright }) =>
        `<circle cx="12" cy="12" r="8.8" ${body} ${edge(rim)}/>` +
        `<path d="M12 12V4.7A7.3 7.3 0 0 1 18.8 14.8Z" fill="${jewel}" fill-opacity=".26"/>` +
        line("M12 5.4A6.6 6.6 0 0 1 18.1 14.5", jewel, 1.7) +
        line("M12 7.4V12l3.1 1.8", bright, 1.6),
    gallery: ({ body, back, rim, hole, jewel }) =>
        `<rect x="2.8" y="6.2" width="12.4" height="12.6" rx="2.5" transform="rotate(-7 2.8 6.2)" fill="${back}" ` +
        `${edge(rim, 1.15)}/>` +
        `<rect x="7.6" y="4.4" width="13.2" height="14" rx="2.8" fill="${hole}"/>` +
        `<rect x="7.6" y="4.4" width="13.2" height="14" rx="2.8" ${body} ${edge(rim)}/>` +
        `<path d="M14.2 7.6 17.5 11.4 14.2 15.2 10.9 11.4Z" fill="${jewel}"/>`,
    home: ({ body, rim, jewel }) =>
        `<path d="M3.4 10.6 12 3.4l8.6 7.2v8.2a2 2 0 0 1-2 2H5.4a2 2 0 0 1-2-2Z" ${body} ${edge(rim)}/>` +
        `<path d="M9.5 20.8v-5.6a2.5 2.5 0 0 1 5 0v5.6Z" fill="${jewel}"/>`,
    desktop: ({ body, rim, jewel }) =>
        line("M9 20h6M12 16.6V20", rim, 1.55) +
        `<rect x="2.4" y="3.8" width="19.2" height="12.8" rx="2.6" ${body} ${edge(rim)}/>` +
        `<rect x="6.4" y="12.6" width="11.2" height="2.1" rx="1.05" fill="${jewel}"/>`,
    documents: ({ body, rim, jewel, detail }) =>
        `<path d="M5.4 3h8.3L19 8.3v11.1a2 2 0 0 1-2 2H7.4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z" ${body} ${edge(rim)}/>` +
        `<path d="M13.6 3v4.2a1.2 1.2 0 0 0 1.2 1.2H19Z" fill="${jewel}"/>` +
        line("M8.5 13h7M8.5 16.4h4.5", detail, 1.45),
    downloads: ({ body, rim, jewel }) =>
        `<path d="M3.4 14.4v3.4a2.7 2.7 0 0 0 2.7 2.7h11.8a2.7 2.7 0 0 0 2.7-2.7v-3.4h-3v2.5a1 1 0 0 1-1 1H7.4` +
        `a1 1 0 0 1-1-1v-2.5Z" ${body} ${edge(rim)}/>` +
        line("M12 3.6v9.8m0 0-3.8-3.7m3.8 3.7 3.8-3.7", jewel, 2.2),
    pictures: ({ body, rim, back, detail, jewel }) =>
        `<rect x="2.6" y="4" width="18.8" height="16" rx="2.8" ${body} ${edge(rim)}/>` +
        `<path d="M4 18.6 9.4 12.6l3.4 3.4 2.7-2.7 4.5 5.3Z" fill="${back}" ${edge(detail, 1.05)}/>` +
        `<circle cx="15.6" cy="8.6" r="2.1" fill="${jewel}"/>`,
    music: ({ detail, jewel }) =>
        line("M9.6 16.2V6.2a1.2 1.2 0 0 1 .95-1.17l8.2-1.7a1 1 0 0 1 1.25.97V14.4M9.6 8.8 20 6.6", detail, 1.9) +
        `<ellipse cx="7.4" cy="17.2" rx="3" ry="2.35" fill="${jewel}"/>` +
        `<ellipse cx="17.8" cy="15.2" rx="3" ry="2.35" fill="${jewel}"/>`,
    videos: ({ body, rim, detail, jewel }) =>
        `<rect x="2.6" y="4" width="18.8" height="16" rx="2.8" ${body} ${edge(rim)}/>` +
        line("M6.2 6.8h1.8M11.1 6.8h1.8M16 6.8h1.8", detail, 1.35) +
        `<path d="M10.1 10.1 15.7 13.1 10.1 16.1Z" fill="${jewel}" ${edge(jewel, 0.8)}/>`,
    drive: ({ body, back, rim, detail, bright }) =>
        `<rect x="2.6" y="2.6" width="18.8" height="18.8" rx="3.4" ${body}/>` +
        `<path d="M2.6 15h18.8v3a3.4 3.4 0 0 1-3.4 3.4H6a3.4 3.4 0 0 1-3.4-3.4Z" fill="${back}"/>` +
        `<rect x="2.6" y="2.6" width="18.8" height="18.8" rx="3.4" fill="none" ${edge(rim)}/>` +
        line("M6 5.6v7h2c1.7 0 2.7-1.4 2.7-3.5S9.7 5.6 8 5.6Z", bright, 1.55) +
        line("M5.6 18.2h6.8M14.6 7.4h3.6", detail, 1.3),
    bin: ({ body, rim, hole }) =>
        line("M9 6.6V5a1.4 1.4 0 0 1 1.4-1.4h3.2A1.4 1.4 0 0 1 15 5v1.6", rim, 1.45) +
        `<path d="M5.2 7.6h13.6l-1.3 11.4a2 2 0 0 1-2 1.8H8.5a2 2 0 0 1-2-1.8Z" ${body} ${edge(rim)}/>` +
        line("M3.8 7.6h16.4", rim, 1.6) +
        line("M9.8 11.2v6M14.2 11.2v6", hole, 1.55),
    settings: ({ body, rim, jewel }) =>
        `<path d="M10.23 4.92 10.57 2.41 13.43 2.41 13.77 4.92A7.3 7.3 0 0 1 15.76 5.74L17.77 4.2 19.8 6.23 18.26 8.24` +
        `A7.3 7.3 0 0 1 19.08 10.23L21.59 10.57 21.59 13.43 19.08 13.77A7.3 7.3 0 0 1 18.26 15.76L19.8 17.77 ` +
        `17.77 19.8 15.76 18.26A7.3 7.3 0 0 1 13.77 19.08L13.43 21.59 10.57 21.59 10.23 19.08A7.3 7.3 0 0 1 8` +
        `.24 18.26L6.23 19.8 4.2 17.77 5.74 15.76A7.3 7.3 0 0 1 4.92 13.77L2.41 13.43 2.41 10.57 4.92 10.23A7` +
        `.3 7.3 0 0 1 5.74 8.24L4.2 6.23 6.23 4.2 8.24 5.74Z" ${body} ${edge(rim)}/>` +
        `<circle cx="12" cy="12" r="2.9" fill="${jewel}"/>`,
};

/** The place on a ground of 24 by 24, in its color and in the grays that go with the dark or the light. */
export function emblemOf(look: Look, place: string, color: string, isDark: boolean): string {
    const [top, foot, back, rim, detail, hole, bright] = isDark
        ? ["#464351", "#2e2c36", "#24222b", "#686478", "#9692a6", "#17151c", "#eceaf3"]
        : ["#dbdde8", "#c0c4d4", "#a9aec2", "#777c91", "#52566a", "#f3f3f6", "#20212b"];
    const body = painted(look, `${top} to ${foot}`);
    return (PLACES[place] ?? PLACES.documents)({
        body,
        back,
        rim,
        detail,
        bright,
        hole,
        jewel: jewelOf(color, isDark),
    });
}
