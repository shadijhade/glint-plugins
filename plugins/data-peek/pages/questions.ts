// The questions that the person asked before, for each file.

import { store } from "glint";

const KEY = "questions";

/** Of how many files they are kept, and how many of each. */
const MOST_FILES = 100;
const MOST_QUESTIONS = 20;

/** The most letters of one that is kept. A longer one is mostly a list of values. */
const MOST_LETTERS = 2000;

/** The questions for one or more files that were chosen together. The newest ones come first, also among the files. */
type Asked = { readonly paths: string; readonly questions: readonly string[] };

export async function questionsFor(paths: string): Promise<readonly string[]> {
    const all: Asked[] | null = await store.get(KEY);
    return all?.find((asked) => asked.paths === paths)?.questions ?? [];
}

/** Keeps a question, and gives all that are kept now for these files. */
export async function keepQuestion(paths: string, question: string): Promise<readonly string[]> {
    const all: Asked[] = (await store.get(KEY)) ?? [];
    const before = all.find((asked) => asked.paths === paths)?.questions ?? [];
    if (question.length > MOST_LETTERS) return before;
    const questions = [question, ...before.filter((other) => other !== question)].slice(0, MOST_QUESTIONS);
    const others = all.filter((asked) => asked.paths !== paths);
    await store.set(KEY, [{ paths, questions }, ...others].slice(0, MOST_FILES));
    return questions;
}
