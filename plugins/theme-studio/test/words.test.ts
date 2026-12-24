import assert from "node:assert/strict";
import { test } from "node:test";
import { ar } from "../words/ar.ts";
import { de } from "../words/de.ts";
import { es } from "../words/es.ts";
import { he } from "../words/he.ts";
import { pl } from "../words/pl.ts";
import { ptBR } from "../words/pt-BR.ts";
import { ru } from "../words/ru.ts";
import { tr } from "../words/tr.ts";
import { zhCN } from "../words/zh-CN.ts";
import { en } from "../words.ts";

type Forms = Partial<Record<Intl.LDMLPluralRule, string>>;

const LANGUAGES: Record<string, Record<string, string | Forms>> = {
    ar,
    de,
    es,
    he,
    pl,
    "pt-BR": ptBR,
    ru,
    tr,
    "zh-CN": zhCN,
};

/** The values in a sentence: `{name}`. */
const valuesIn = (sentence: string): string[] => [...new Set(sentence.match(/\{\w+\}/g))].sort();

/** The forms that a sentence about up to a hundred things needs. In Spanish there is one more, for millions. */
function formsOf(language: string): string[] {
    const rules = new Intl.PluralRules(language);
    return [...new Set(["other", ...Array.from({ length: 101 }, (_, n) => rules.select(n))])].sort();
}

for (const [language, words] of Object.entries(LANGUAGES)) {
    test(`all sentences are there in "${language}", with what is put into them`, () => {
        assert.deepEqual(Object.keys(words), Object.keys(de));
        for (const [sentence, said] of Object.entries(words)) {
            if (typeof said !== "string") {
                assert.ok(Object.hasOwn(en, sentence) || sentence === "{n} more", sentence);
                assert.deepEqual(Object.keys(said).sort(), formsOf(language), sentence);
            }
            const whole = typeof said === "string" ? said : (said.other ?? "");
            assert.notEqual(whole.trim(), "", sentence);
            assert.deepEqual(valuesIn(whole), valuesIn(sentence), sentence);
        }
    });
}
