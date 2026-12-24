// The lines of a plain text. Most mail has them no longer than about 76 characters, and a pane is often narrower: there
// every second line would be a short one. So lines that only a program broke are joined again.

/**
 * A text by RFC 3676 ("format=flowed"), whose lines go on in the next one where they end with a space. With
 * `dropsSpaces` that space was put there for this alone.
 */
export function unflowed(text: string, dropsSpaces: boolean): string {
    const lines: string[] = [];
    let isOpen = false;
    let before = "";
    for (const line of text.split(/\r?\n/)) {
        const [marks] = /^>*/.exec(line) ?? [""];
        const words = line.slice(marks.length).replace(/^ /, "");
        const goesOn = words.endsWith(" ") && words !== SIGNATURE;
        const kept = goesOn && dropsSpaces ? words.slice(0, -1) : words;
        if (isOpen && marks === before && words !== SIGNATURE) lines[lines.length - 1] += kept;
        else lines.push(marks && kept ? `${marks} ${kept}` : marks + kept);
        isOpen = goesOn;
        before = marks;
    }
    return lines.join("\n");
}

/** The line between a text and the signature below it. */
export const SIGNATURE = "-- ";

/** Programs break lines at a width between these two. */
const NARROWEST = 50;
const WIDEST = 100;

/** How long the lines of a text are at most if a program broke them, or 0 if that isn't so. */
export function widthOf(lines: readonly string[]): number {
    // A long address can't be broken, so it says nothing about the others.
    const width = lines.reduce((width, line) => (line.includes(" ") ? Math.max(width, line.length) : width), 0);
    return width >= NARROWEST && width <= WIDEST ? width : 0;
}

/** Joins the `lines` of a paragraph where the next word had no room in the line before. */
export function unwrapped(lines: readonly string[], width: number): string[] {
    const joined: string[] = [];
    for (const [at, line] of lines.entries()) {
        const before = lines[at - 1];
        const words = line.trim();
        const hadNoRoom = before !== undefined && before.length + 1 + words.split(" ", 1)[0].length > width;
        if (width > 0 && hadNoRoom && !isPoint(words)) joined[joined.length - 1] += ` ${words}`;
        else joined.push(line.trimEnd());
    }
    return joined;
}

/** Whether a line begins a point of a list. */
const isPoint = (line: string): boolean => /^([-*•+]|\d{1,3}[.)]) /.test(line);

/** Puts something before each line of a text, and something else before its first one if that is given. */
export const indented = (text: string, others: string, first = others): string =>
    text
        .split("\n")
        .map((line, at) => (at === 0 ? first : others) + line)
        .map((line) => line.trimEnd())
        .join("\n");

/** The text without those of the `signs` that stand at its end. */
export function withoutEnd(text: string, signs: string): string {
    let end = text.length;
    while (end > 0 && signs.includes(text[end - 1])) end -= 1;
    return text.slice(0, end);
}
