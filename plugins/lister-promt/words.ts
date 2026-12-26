// What the plugin says in Russian, by the sentences in its code. In every other language it says them in English.

import { words } from "glint";

export const say = words({
    en: {
        "{n} nodes in the prompt graph · processed on this PC": {
            one: "{n} node in the prompt graph · processed on this PC",
            other: "{n} nodes in the prompt graph · processed on this PC",
        },
    },
    ru: {
        "This file isn't a valid PNG.": "Файл не является корректным PNG.",
        "This PNG has more than 16 MB of metadata.": "Метаданные PNG превышают допустимый размер 16 МБ.",
        "This PNG couldn't be read.": "Не удалось прочитать PNG.",
        "This PNG has no ComfyUI metadata (prompt or workflow).":
            "В PNG не найдены метаданные ComfyUI (prompt / workflow).",
        "The picture is on the left. There is no metadata in this file.":
            "Изображение показано слева. Метаданные в этом файле отсутствуют.",
        off: "выключена",
        "strength 0": "нулевая сила",
        "Not used (BasicGuider)": "Не используется (BasicGuider)",
        "The prompt's text couldn't be found in the graph.":
            "Текстовый промпт не удалось определить по структуре графа.",
        "Copy positive prompt": "Копировать Positive Prompt",
        "A text node looks like a negative prompt. Check what it is for.":
            "Обнаружена текстовая нода, похожая на Negative Prompt; её назначение требует проверки.",
        "There is no separate negative prompt in the graph.": "Отдельный Negative Prompt в графе не обнаружен.",
        "Generation parameters": "Параметры генерации",
        "Copy parameters": "Копировать параметры",
        "Not set": "Не задано",
        Models: "Модели",
        "No model loaders were found.": "Загрузчики моделей не обнаружены.",
        "This workflow uses Ideogram46MagicPrompt. The text that it generated isn't saved in the prompt block, so this is the original text from the graph.":
            "В workflow присутствует Ideogram46MagicPrompt. Его сгенерированный результат не записан как готовый текст в блоке prompt; здесь показан исходный текст из графа.",
        "Workflow JSON found: {n} characters.": {
            one: "Workflow JSON найден. Размер: {n} символ.",
            few: "Workflow JSON найден. Размер: {n} символа.",
            many: "Workflow JSON найден. Размер: {n} символов.",
            other: "Workflow JSON найден. Размер: {n} символа.",
        },
        "Copy workflow JSON": "Копировать Workflow JSON",
        "{n} nodes in the prompt graph · processed on this PC": {
            one: "{n} нода prompt-графа · обработка выполняется локально.",
            few: "{n} ноды prompt-графа · обработка выполняется локально.",
            many: "{n} нод prompt-графа · обработка выполняется локально.",
            other: "{n} ноды prompt-графа · обработка выполняется локально.",
        },
    },
});
