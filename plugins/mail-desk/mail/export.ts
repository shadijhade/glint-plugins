// Writes a message for somebody who has no mail program: as a page for the browser, or as a plain text.

import { app, format } from "glint";
import { cleaned, type Embedded, escaped } from "../html/clean.ts";
import { treeOf } from "../html/tree.ts";
import { writePlain } from "../text/plain.ts";
import { say } from "../words.ts";
import { bytesIn, nameOf } from "./files.ts";
import { comparable, type Message } from "./message.ts";
import { inFull } from "./people.ts";
import { textOf } from "./text.ts";
import { textsOf } from "./write.ts";

/** What stands above the text, line by line. */
function linesAbove({ subject, from, to, cc, bcc, sent, attachments }: Message): (readonly [string, string])[] {
    const files = attachments.filter(({ isInText }) => !isInText).map(nameOf);
    const all = [
        [say("Subject"), subject],
        [say("From"), from.map(inFull).join(", ")],
        [say("To"), to.map(inFull).join(", ")],
        [say("Copies"), cc.map(inFull).join(", ")],
        [say("Hidden copies"), bcc.map(inFull).join(", ")],
        [say("Sent"), sent ? format.date(new Date(sent.time)) : ""],
        [say("Attached"), files.join(", ")],
    ] as const;
    return all.filter(([, value]) => value);
}

/** The message as a plain text. */
export function asText(message: Message): string {
    const facts = linesAbove(message).map((fact) => fact.join(": "));
    const texts = textsOf(message).map((body) =>
        body.plain?.trim() ? body.plain : writePlain(textOf({ ...message, bodies: [body] }).blocks),
    );
    return [facts.join("\n"), ...texts].join("\n\n").replace(/\r\n?|\n/g, "\r\n");
}

/** Nothing is fetched for the page, whatever its text says. */
const POLICY = "default-src 'none'; img-src data:; style-src 'unsafe-inline'";

/** With "contain", a text can't put anything over the facts that stand above it. */
const STYLE = `
body { font: 11pt/1.45 "Segoe UI", system-ui, sans-serif; margin: 2em auto; max-width: 60em; padding: 0 1em; }
header { border-bottom: 1px solid #ccc; margin-bottom: 1.5em; padding-bottom: 1em; }
h1 { font-size: 1.4em; }
header th { font-weight: normal; opacity: 0.7; padding-inline-end: 1em; text-align: start; vertical-align: top; }
main { contain: paint; }
.plain { white-space: pre-wrap; }
img { max-width: 100%; }
`;

/** The message as a page that stands by itself, with its pictures in it. */
export async function asPage(message: Message): Promise<string> {
    const title = escaped(message.subject || say("No subject"));
    const embedded = await picturesIn(message);
    const facts = linesAbove({ ...message, subject: "" }).map(
        ([name, value]) => `<tr><th>${escaped(name)}</th><td dir="auto">${escaped(value)}</td></tr>`,
    );
    const texts = textsOf(message).map(({ html, plain = "" }) =>
        html === undefined
            ? `<div class="plain" dir="auto">${escaped(plain)}</div>`
            : `<div>${cleaned(treeOf(html), embedded)}</div>`,
    );
    return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${POLICY}">
<title>${title}</title>
<style>${STYLE}</style>
</head>
<body>
<header lang="${app.language}" dir="${app.isRightToLeft ? "rtl" : "ltr"}">
<h1 dir="auto">${title}</h1>
<table>${facts.join("\n")}</table>
</header>
<main>
${texts.join("\n")}
</main>
</body>
</html>
`;
}

/** The pictures that the text shows, by the sources that it has for them. */
async function picturesIn({ attachments }: Message): Promise<Embedded> {
    const pictures = new Map<string, string>();
    for (const file of attachments.filter(({ isInText }) => isInText)) {
        const bytes = await bytesIn(file);
        if (!bytes) continue;
        const type = /^image\/[\w.+-]+$/.test(file.type) ? file.type : "image/png";
        const address = `data:${type};base64,${bytes.toBase64()}`;
        for (const source of file.sources) pictures.set(comparable(source), address);
    }
    return (source) => (/^\s*data:image\//i.test(source) ? source.trim() : pictures.get(comparable(source)));
}
