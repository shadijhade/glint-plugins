// Finds texts by the words that somebody types into a search box.

/** What somebody pastes into the box can be longer than any text that is searched, and than a pattern can be. */
const LONGEST = 1000;

/** Whether all the `words` stand somewhere in the texts of a thing, whatever their capitals are. */
export function finder(words: string): (...texts: readonly string[]) => boolean {
    const patterns = words.slice(0, LONGEST).split(/\s+/).filter(Boolean).map(patternOf);
    return (...texts) => patterns.every((one) => texts.some((text) => one.test(text)));
}

const patternOf = (word: string): RegExp => new RegExp(word.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&"), "iu");
