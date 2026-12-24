// "Ask with SQL…": questions about the tables of one or more files.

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
import { keepQuestion, questionsFor } from "./questions.ts";
import { reasonOf } from "./reasons.ts";
import { columnsOf, type Named, namesIn } from "./table-names.ts";

/** Of how many tables the page has the columns, and the most letters of those of one table. */
const MOST_TABLES = 50;
const MOST_COLUMNS = 2000;

/** The most letters of a question in the list of earlier ones. */
const MOST_OF_QUESTION = 100;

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
    let question = first;
    let number = 0;
    let answered: Answered | undefined;
    let wrong: Content;
    let saved: Item | undefined;

    const answerNow = (): Answer => {
        let rows = 0;
        return answerTo(question, asked, (more) => progress(say("{n} rows read", { n: (rows += more) })));
    };
    const answer = async (to: string) => {
        question = to;
        number += 1;
        answered = wrong = saved = undefined;
        const showNow = (now: Answered) => {
            answered = now;
            show();
        };
        try {
            await read(answerNow(), `answer ${number}`, showNow);
            if (question !== first) earlier = await keepQuestion(paths, question);
        } catch (error) {
            wrong = error instanceof Mistake ? mistakeIn(question, error) : ui.note(reasonOf(error), "bad");
        }
    };
    const save = async () => {
        // It is asked once more, as the page has only the first rows of the answer.
        saved = await saveBeside(items[0], answerNow(), format);
    };

    show(() => [
        earlierField(earlier, question, answer),
        ui.input(say("Question"), question, {
            id: "question",
            lines: 5,
            code: true,
            hint: say("Ctrl+Enter asks it"),
        }),
        answered && [
            answerOf(answered),
            formatField(say("Save as"), format, (to) => void (format = to)),
            ui.button(say("Save"), save),
            saved && ui.note(say("“{name}” is saved", { name: saved }), "good"),
        ],
        wrong,
        about,
        ui.button(say("Ask"), ({ fields }) => answer(fields.question), { main: true }),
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
