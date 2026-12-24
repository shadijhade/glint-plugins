// What Glint's own plugins say in other languages: each file in a plugin's `words/` has all sentences of its code, with the
// same values in them and the forms that numbers need there.

import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const PLUGINS = fileURLToPath(new URL("../../plugins", import.meta.url));

/** The first argument of `say(…)` where it is written out. */
const SAID = /\bsay\(\s*("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')/g;

const textAt = (...path) => readFileSync(join(...path), "utf8").replaceAll("\r\n", "\n");

/** The code of the plugin in `folder` that isn't about words, as one text. */
function codeOf(folder) {
    const isLeftOut = (path) => /^(?:words|test|lib)[\\/]/.test(path) || path === "words.ts";
    const paths = readdirSync(folder, { recursive: true }).filter((path) => path.endsWith(".ts") && !isLeftOut(path));
    return paths.map((path) => textAt(folder, path)).join("\n");
}

/** Whether a `sentence` stands in the `code`, in any kind of quotes. One word can also be made from a name there. */
function isIn(code, sentence) {
    const inQuotes = (quote) => {
        const text = sentence.replaceAll("\\", "\\\\").replaceAll(quote, `\\${quote}`);
        return code.includes(`${quote}${text}${quote}`);
    };
    const isName = /^\w+$/.test(sentence) && code.toLowerCase().includes(sentence.toLowerCase());
    return isName || ['"', "'", "`"].some(inQuotes);
}

/** The text that a string of the code stands for. */
const textOf = (string) => new Function(`return ${string}`)();

/** The forms that English has, which are in `words.ts`. */
function formsIn(folder) {
    const forms = /^export const en = (\{[^]*?^\});$/m.exec(textAt(folder, "words.ts"))?.[1];
    return forms === undefined ? {} : textOf(forms);
}

const valuesIn = (sentence) => [...new Set(sentence.match(/\{\w+\}/g))].sort();
const commandsIn = (sentence) => sentence.match(/`[^`]*`/g) ?? [];

/**
 * The forms that a sentence needs for the numbers from 1 to 1,000. In Arabic there is one more for none, and in Spanish
 * for millions: "other" does for both.
 */
function formsOf(language) {
    const rules = new Intl.PluralRules(language);
    return [...new Set(["other", ...Array.from({ length: 1_000 }, (_, n) => rules.select(n + 1))])].sort();
}

/** What is wrong with `said`, the words for a `sentence` in a `language`. `isCounted`: English has forms of it. */
function* faultsOf(sentence, said, language, isCounted) {
    const forms = typeof said === "string" ? { other: said } : said;
    if (typeof said !== "string") {
        if (!isCounted && !valuesIn(sentence).includes("{n}")) yield "It has forms, and nothing to count";
        const named = Object.keys(said).filter((form) => form !== "zero");
        if (`${named.sort()}` !== `${formsOf(language)}`) yield `Its forms are ${named}`;
    }
    if (`${valuesIn(forms.other ?? "")}` !== `${valuesIn(sentence)}`) yield "It has other values";
    for (const text of Object.values(forms)) {
        if (text !== text.trim() || text === "") yield "It is empty, or has spaces around it";
        if (!valuesIn(text).every((value) => valuesIn(sentence).includes(value))) yield "One form has other values";
        if (`${commandsIn(text)}` !== `${commandsIn(sentence)}`) yield "Its commands are others";
    }
}

for (const id of readdirSync(PLUGINS)) {
    const folder = join(PLUGINS, id);
    const isOurs = JSON.parse(textAt(folder, "plugin.json")).author === "Glint";
    if (!isOurs || !existsSync(join(folder, "words"))) continue;

    const languages = readdirSync(join(folder, "words")).map((file) => file.replace(/\.ts$/, ""));
    const wordsIn = async (language) =>
        Object.values(await import(pathToFileURL(join(folder, "words", `${language}.ts`)).href))[0];

    test(`${id} has all its sentences in ${languages.length} languages`, async () => {
        const code = codeOf(folder);
        const inCode = new Set(Array.from(code.matchAll(SAID), ([, string]) => textOf(string)));
        const english = Object.keys(formsIn(folder));
        const faults = [];
        for (const language of languages) {
            const words = await wordsIn(language);
            const missing = [...inCode, ...english].filter((sentence) => !Object.hasOwn(words, sentence));
            faults.push(...missing.map((sentence) => `${language}: “${sentence}” is missing`));
            for (const [sentence, said] of Object.entries(words)) {
                if (!isIn(code, sentence)) faults.push(`${language}: nobody says “${sentence}”`);
                const wrong = faultsOf(sentence, said, language, english.includes(sentence));
                faults.push(...Array.from(wrong, (what) => `${language}: ${what}: ${sentence}`));
            }
        }
        assert.deepEqual(faults, []);
    });
}
