// "Ask with SQL…": questions about the tables of one or more files, also in the person's own words.

import { type Call, type Content, type Item, ui } from "glint";
import { type Format, typeOf, written } from "../data/write.ts";
import { type Answer, answerTo } from "../sql/ask.ts";
import { Mistake } from "../sql/mistake.ts";
import { say } from "../words.ts";
import { type Answered, answerOf, mistakeIn, read } from "./answer.ts";
import { shortened } from "./cells.ts";
import { firstOf } from "./choices.ts";
import { notesOf, openFiles } from "./files.ts";
import { formatField, usualFormat } from "./formats.ts";
import { questionsInWords } from "./in-words.ts";
import { keepQuestion, questionsFor } from "./questions.ts";
import { reasonOf } from "./reasons.ts";
import { columnsOf, type Named, namesIn } from "./table-names.ts";

/** Of how many tables the page has the columns, and the most letters of those of one table. */
const MOST_TABLES = 50;
const MOST_COLUMNS = 2000;

/** The most letters of a question in the list of earlier ones. */
const MOST_OF_QUESTION = 100;

/** What was asked last, and what came of it. */
type Now = { readonly question: string; answered?: Answered; wrong?: Content; saved?: Item };

export async function ask(call: Call): Promise<void> {
    const { items, show, progress } = call;
    const { files, failures } = await openFiles(call);
    const asked = files.map(({ name, source }) => ({ ...source, name }));
    const names = namesIn(asked);
    const first = await firstQuestion(names);
    const paths = items.map(({ path }) => path).join("\n");
    const about = [notesOf(files, failures), tablesOf(names)];

    let earlier = await questionsFor(paths);
    let format = await usualFormat();
    let now: Now = { question: first };
    /** The SQL that stands in the field. */
    let typed = first;
    let number = 0;

    const answerNow = (): Answer => {
        let rows = 0;
        return answerTo(now.question, asked, (more) => progress(say("{n} rows read", { n: (rows += more) })));
    };
    /** Answers a question on the page, and says how many rows there are, or throws what is wrong with it. */
    const answerOrThrow = async (question: string): Promise<number> => {
        const mine: Now = { question };
        now = mine;
        typed = question;
        number += 1;
        const count = await read(answerNow(), `answer ${number}`, (answered) => {
            mine.answered = answered;
            show();
        });
        if (question !== first) earlier = await keepQuestion(paths, question);
        return count;
    };
    const answer = async (question: string) => {
        inWords.clear();
        try {
            await answerOrThrow(question);
        } catch (error) {
            now.wrong = error instanceof Mistake ? mistakeIn(question, error) : ui.note(reasonOf(error), "bad");
        }
    };
    /** Answers one for an agent. What is wrong with it is for that alone, and the page stays as it was. */
    const answerForAgent = async (question: string): Promise<number> => {
        const [before, typedBefore] = [now, typed];
        try {
            return await answerOrThrow(question);
        } catch (error) {
            [now, typed] = [before, typedBefore];
            throw error;
        }
    };
    const desk = { files: asked, names, question: () => typed, answer: answerForAgent, progress };
    const inWords = await questionsInWords(desk);
    /** Asks what the person has said in their own words, unless the SQL is another one now, too. */
    const askNew = () => (inWords.isNew() && typed === now.question ? inWords.ask() : answer(typed));
    const save = async () => {
        // It is asked once more, as the page has only the first rows of the answer.
        now.saved = await saveBeside(items[0], answerNow(), format);
    };

    show(() => [
        inWords.show(),
        earlierField(earlier, now.question, answer),
        ui.input(say("Question in SQL"), typed, {
            id: "question",
            lines: 5,
            code: true,
            hint: say("Ctrl+Enter asks it"),
            change: (to) => void (typed = to),
        }),
        now.answered && [
            answerOf(now.answered),
            formatField(say("Save as"), format, (to) => void (format = to)),
            ui.button(say("Save"), save),
            now.saved && ui.note(say("“{name}” is saved", { name: now.saved }), "good"),
        ],
        now.wrong,
        about,
        ui.button(say("Ask"), askNew, { main: true }),
    ]);
    await answer(first);
    show();
}

/** A question that makes sense at once: the first rows of a table that has some. */
async function firstQuestion(names: readonly Named[]): Promise<string> {
    const filled = await firstOf(names.map(({ choice }) => choice));
    const { name } = names.find(({ choice }) => choice === filled) ?? names[0];
    return `SELECT * FROM ${name} LIMIT 100`;
}

/** Writes all rows of an answer into a new file. */
function saveBeside(item: Item, { columns, rows }: Answer, format: Format): Promise<Item> {
    const name = say("{name} answer", { name: item.stem });
    return item.beside(`${name}.${typeOf(format)}`).write(written(format, columns, rows()));
}

/** The field to choose one of the questions that were asked before. */
function earlierField(earlier: readonly string[], now: string, choose: (question: string) => unknown): Content {
    const inOneLine = (question: string) => shortened(question.replace(/\s+/g, " "), MOST_OF_QUESTION);
    const of = earlier.map((value) => ({ value, label: inOneLine(value) }));
    const chosen = earlier.includes(now) ? now : undefined;
    return of.length > 0 && ui.choice(say("Earlier questions"), chosen, of, { change: choose });
}

/** The names of the tables as they are written in a question, each with those of its columns. */
function tablesOf(names: readonly Named[]): Content {
    const shown = names.slice(0, MOST_TABLES);
    const facts = shown.map((named): [string, string] => [named.name, shortened(columnsOf(named), MOST_COLUMNS)]);
    const n = names.length - shown.length;
    return [ui.text(`#### ${say("Tables")}`), ui.facts(facts), n > 0 && ui.text(say("And {n} more.", { n }))];
}
