// Texts that a Parquet file doesn't call so. Impala, ClickHouse and others have written such files, and what is in
// their columns would be taken for mere bytes.

import { isUtf8, NO_TEXT, utf8From } from "../../data/bytes.ts";
import { numberIn, type Struct, structIn, structsIn } from "./thrift.ts";
import { BYTES } from "./types.ts";

/**
 * Marks the columns that have texts, as older files do. Columns are the elements of the schema with no others in them.
 */
export function withTextsMarked(elements: readonly Struct[], groups: readonly Struct[], writer: string): Struct[] {
    const chunks = groups.map((group) => structsIn(group, 1));
    let column = -1;
    return elements.map((element) => {
        if (numberIn(element, 5)) return element;
        column += 1;
        const isUnmarked = numberIn(element, 1) === BYTES && !element.has(6) && !element.has(10);
        if (!isUnmarked) return element;
        const ends = chunks.flatMap((all) => endsOf(all[column]));
        // Mere bytes have something at one of their ends that is no text.
        const hasTexts = writer.startsWith("impala") || (ends.length > 0 && ends.every(isText));
        return hasTexts ? new Map([...element, [6, 0]]) : element;
    });
}

/**
 * The least and the greatest value of a column in a group of rows, if the file has them. Old ones have other fields.
 */
function endsOf(chunk: Struct | undefined): Uint8Array[] {
    const about = chunk && structIn(chunk, 3);
    const statistics = about && structIn(about, 12);
    return [1, 2, 5, 6].map((field) => statistics?.get(field)).filter((end) => end instanceof Uint8Array);
}

/** So many bytes tell what a value is. */
const HEAD = 1000;

function isText(bytes: Uint8Array): boolean {
    const head = bytes.subarray(0, HEAD);
    return isUtf8(head) && utf8From(head).search(NO_TEXT) < 0;
}
