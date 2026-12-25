// Reads the tables of winget and Scoop. Neither has another output for them, so the columns are found as a person finds
// them: they begin where the words above the dashes do.

/** A table of winget's. */
export interface Table {
    /** The line above its heads, which can say what it is about. */
    above: string;
    /** What stands in its rows, column by column. */
    rows: string[][];
}

/** What takes two places in a terminal: the letters of Chinese, Japanese and Korean, and emoji, but for flags. */
const WIDE = /^[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff01-\uff60\uffe0-\uffe6]/;
const WIDE_BEYOND = /^(?!\p{Regional_Indicator})[\u{17000}-\u{1b2ff}\u{20000}-\u{3fffd}\p{Emoji_Presentation}]/u;

/** How winget's names for programs begin: `Mozilla.Firefox`, `9NP49GZ57VX6` in the Store, `ARP\…` for one from elsewhere. */
const ID = /^(?:(?:ARP|MSIX)\\|\S+\.\S|[A-Z0-9]{12,}(?:\s|$)|\S+…)/;

/** The heads of two words that Korean has. Versions such as `7.30 (55)` can have a blank just where these have it. */
const TWO_WORDS = /사용 가능|장치 ID/g;

const letters = new Intl.Segmenter();

/** The tables of winget in `lines`. Their heads are in the language of Windows, and other lines can follow at once. */
export function wingetTables(lines: string[]): Table[] {
    const dashes = lines.flatMap((line, at) => (at > 0 && /^-{4,}$/.test(line) ? [at] : []));
    return dashes.map((at, number) => {
        const heads = placesOf(lines[at - 1].replace(TWO_WORDS, (head) => head.replace(" ", "_")));
        const starts = heads.flatMap((_, place) => (beginsAt(heads, place) ? [place] : []));
        const next = dashes[number + 1] ?? lines.length + 1;
        const rows = rowsOf(lines.slice(at + 1, next - 1), starts[1]);
        // A head can have two words, but only a column has values that begin below its word, with a space before all.
        const columns = starts.filter(
            (start) => rows.every((row) => isBlank(row[start - 1])) && rows.some((row) => beginsAt(row, start)),
        );
        return { above: lines[at - 2] ?? "", rows: rows.map((row) => cellsOf(row, columns)) };
    });
}

/** The rows among `lines`, by places. Each has the name that winget has for a program at the place `id`. */
function rowsOf(lines: string[], id: number): string[][] {
    // One without isn't the end of them: it can have an emoji that is newer than winget, which gives it less room.
    return lines.map(placesOf).filter((row) => isBlank(row[id - 1]) && ID.test(row.slice(id).join("")));
}

/** The letters of `line` by the places that they have in a terminal. After a wide one there is a place with nothing. */
function placesOf(line: string): string[] {
    return Array.from(letters.segment(line), ({ segment }) => segment).flatMap((letter) =>
        WIDE.test(letter) || WIDE_BEYOND.test(letter) ? [letter, ""] : [letter],
    );
}

const isBlank = (place: string | undefined) => place === undefined || place === " ";
const beginsAt = (row: string[], place: number) => !isBlank(row[place]) && isBlank(row[place - 1]);

const cellsOf = (row: string[], columns: number[]) =>
    columns.map((start, number) =>
        row
            .slice(start, columns[number + 1])
            .join("")
            .trim(),
    );

/** The rows of the PowerShell table in `lines`, by their heads. Those on the right are missing where it was too wide. */
export function powershellTable(lines: string[]): Map<string, string>[] {
    const dashes = lines.findIndex((line) => /^-+(?: +-+)*\s*$/.test(line));
    if (dashes < 1) return [];
    const starts = [...lines[dashes].matchAll(/-+/g)].map(({ index }) => index);
    const cells = (line: string) => starts.map((start, number) => line.slice(start, starts[number + 1]).trim());
    const heads = cells(lines[dashes - 1]);
    const rest = lines.slice(dashes + 1);
    const end = rest.findIndex((line) => line.trim() === "");
    return rest
        .slice(0, end < 0 ? undefined : end)
        .map((line) => new Map(cells(line).map((cell, at) => [heads[at], cell])));
}
