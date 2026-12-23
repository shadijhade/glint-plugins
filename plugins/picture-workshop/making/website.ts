// The icons of a website: the files that browsers and phones look for, by the names that they are known by.

/** A picture among them. */
export interface WebIcon {
    name: string;
    side: number;
    /** Phones put no ground of their own behind it, so it needs one. */
    isSolid?: boolean;
    /** How much of its side the picture fills. */
    part?: number;
    /** What the manifest says that it is for. */
    purpose?: "any" | "maskable";
}

/** Android cuts such an icon to a circle or another shape. What is in a circle of 80 % always stays, and this square is. */
const SAFE = 0.8 * Math.SQRT1_2;

export const WEB_ICONS: readonly WebIcon[] = [
    { name: "favicon-16x16.png", side: 16 },
    { name: "favicon-32x32.png", side: 32 },
    { name: "apple-touch-icon.png", side: 180, isSolid: true },
    { name: "android-chrome-192x192.png", side: 192, purpose: "any" },
    { name: "android-chrome-512x512.png", side: 512, purpose: "any" },
    { name: "maskable-icon-512x512.png", side: 512, isSolid: true, part: SAFE, purpose: "maskable" },
];

/** The sizes in `favicon.ico`, which browsers ask for even when no page names it. */
export const FAVICON_SIDES: readonly number[] = [16, 32, 48];

/** The text of `site.webmanifest`, by which a phone finds the icons once somebody puts the site on its home screen. */
export function webManifest(name: string, color: string): string {
    const icons = WEB_ICONS.filter(({ purpose }) => purpose).map(({ name, side, purpose }) => ({
        src: `/${name}`,
        sizes: `${side}x${side}`,
        type: "image/png",
        purpose,
    }));
    return `${JSON.stringify({ name, icons, theme_color: color, background_color: color }, undefined, 2)}\n`;
}

/** What the head of each page says. */
export const HTML = `<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="icon" href="/favicon-32x32.png" sizes="32x32" type="image/png">
<link rel="icon" href="/favicon-16x16.png" sizes="16x16" type="image/png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
`;
