// The README.md of a plugin as HTML, for its page on the web. It knows what people write there: headings, lists, tables,
// quotes, code and links. HTML in it is shown as the text that it is, and pictures are left out, as in Glint.

import { markup } from "./html.js";

/** How deep lists and quotes are read in one another. What is further down is text. */
const DEEPEST = 8;

const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const HEADING = /^ {0,3}(#{1,6})(?:\s+(.*?))?(?:\s+#+)?\s*$/;
const LINE = /^ {0,3}([-*_])(?:\s*\1){2,}\s*$/;
const QUOTE = /^ {0,3}> ?/;
const ITEM = /^( {0,3})([-*+]|\d{1,9}[.)])( {1,4}|$)/;
const BETWEEN = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;

const isBlank = (line) => line.trim() === "";
const begins = (line) => [FENCE, HEADING, LINE, QUOTE, ITEM].some((pattern) => pattern.test(line));

/** `markdown` as HTML. Links to files lead to where `base` has them. */
export function htmlOf(markdown, base) {
    const lines = markdown.replace(/\r\n?/g, "\n").replace(/\t/g, "    ").split("\n");
    return blocks(lines, { base, depth: 0 });
}

function blocks(lines, around) {
    const found = [];
    for (let at = 0; at < lines.length;) {
        if (isBlank(lines[at])) {
            at += 1;
            continue;
        }
        const [block, next] = blockAt(lines, at, around);
        found.push(block);
        at = next;
    }
    return found;
}

/** The block that begins in the line `at`, and the line behind it. */
function blockAt(lines, at, around) {
    const line = lines[at];
    if (FENCE.test(line)) return codeAt(lines, at);
    const [, signs, title = ""] = HEADING.exec(line) ?? [];
    if (signs) return [headingOf(signs.length, inline(title, around)), at + 1];
    if (LINE.test(line)) return [markup`<hr>`, at + 1];
    if (around.depth < DEEPEST) {
        if (QUOTE.test(line)) return quoteAt(lines, at, around);
        if (ITEM.test(line)) return listAt(lines, at, around);
    }
    if (line.includes("|") && BETWEEN.test(lines[at + 1] ?? "")) return tableAt(lines, at, around);
    let end = at + 1;
    while (end < lines.length && !isBlank(lines[end]) && !begins(lines[end])) end += 1;
    return [markup`<p>${inline(lines.slice(at, end).join("\n").trim(), around)}</p>`, end];
}

/** The page's own title is above all of it. */
function headingOf(level, title) {
    if (level <= 2) return markup`<h2>${title}</h2>`;
    return level === 3 ? markup`<h3>${title}</h3>` : markup`<h4>${title}</h4>`;
}

function codeAt(lines, at) {
    const [, fence] = FENCE.exec(lines[at]);
    const closes = new RegExp(`^ {0,3}${fence[0]}{${fence.length},}\\s*$`);
    let end = at + 1;
    while (end < lines.length && !closes.test(lines[end])) end += 1;
    return [markup`<pre><code>${lines.slice(at + 1, end).join("\n")}</code></pre>`, end + 1];
}

function quoteAt(lines, at, around) {
    let end = at;
    while (end < lines.length && QUOTE.test(lines[end])) end += 1;
    const inside = lines.slice(at, end).map((line) => line.replace(QUOTE, ""));
    // GitHub's own way to write a note.
    if (/^\[!\w+\]\s*$/.test(inside[0])) inside.shift();
    return [markup`<blockquote>${blocks(inside, deeper(around))}</blockquote>`, end];
}

const deeper = (around) => ({ ...around, depth: around.depth + 1 });

function listAt(lines, at, around) {
    const [, , sign] = ITEM.exec(lines[at]);
    const isSame = (line) => ITEM.exec(line)?.[2].at(-1) === sign.at(-1) && !LINE.test(line);
    const items = [];
    let isLoose = false;
    let end = at;
    while (end < lines.length && isSame(lines[end])) {
        const [item, next] = itemAt(lines, end);
        items.push(item);
        end = next;
        const further = lines.slice(end).findIndex((line) => !isBlank(line));
        if (further > 0 && isSame(lines[end + further])) {
            isLoose = true;
            end += further;
        }
    }
    isLoose ||= items.some((item) => item.slice(0, -1).some((line, nth) => isBlank(line) && !isBlank(item[nth + 1])));
    const each = items.map((item) => markup`<li>${isLoose ? blocks(item, deeper(around)) : tight(item, around)}</li>`);
    if (!/\d/.test(sign)) return [markup`<ul>${each}</ul>`, end];
    const first = Number.parseInt(sign, 10);
    return [first === 1 ? markup`<ol>${each}</ol>` : markup`<ol start="${first}">${each}</ol>`, end];
}

/** The lines of the item that begins in the line `at`, without its sign, and the line behind it. */
function itemAt(lines, at) {
    const [head, indent, sign] = ITEM.exec(lines[at]);
    const inside = " ".repeat(Math.max(head.length, indent.length + sign.length + 1));
    const item = [lines[at].slice(head.length)];
    let end = at + 1;
    for (; end < lines.length; end += 1) {
        const line = lines[end];
        const isInside = line.startsWith(inside);
        const goesOn = !isBlank(lines[end - 1]) && !begins(line);
        if (!isBlank(line) && !isInside && !goesOn) break;
        item.push(isInside ? line.slice(inside.length) : line.trimStart());
    }
    while (isBlank(item.at(-1)) && item.length > 1) {
        item.pop();
        end -= 1;
    }
    return [item, end];
}

/** An item of a list whose items stand close to one another: its first lines are no paragraph of their own. */
function tight(item, around) {
    let end = 0;
    while (end < item.length && !isBlank(item[end]) && !begins(item[end])) end += 1;
    return [inline(item.slice(0, end).join("\n").trim(), around), blocks(item.slice(end), deeper(around))];
}

function tableAt(lines, at, around) {
    const cellsOf = (line) =>
        line
            .trim()
            .replace(/^\||(?<!\\)\|$/g, "")
            .split(/(?<!\\)\|/)
            .map((cell) => inline(cell.trim().replaceAll("\\|", "|"), around));
    const heads = cellsOf(lines[at]);
    let end = at + 2;
    while (end < lines.length && !isBlank(lines[end]) && !begins(lines[end])) end += 1;
    const rows = lines.slice(at + 2, end).map((line) => {
        const cells = cellsOf(line);
        return markup`<tr>${heads.map((_, nth) => markup`<td>${cells[nth]}</td>`)}</tr>`;
    });
    const head = markup`<thead><tr>${heads.map((cell) => markup`<th scope="col">${cell}</th>`)}</tr></thead>`;
    return [markup`<table>${head}<tbody>${rows}</tbody></table>`, end];
}

/** What has a meaning within a line. Whatever comes first in a text counts, and of these the first that fits. */
const SIGNS = [
    [/\\([!-/:-@[-`{-~])/, ([, sign]) => sign],
    [/(?<!`)(`+)(?!`)([^]*?[^`])\1(?!`)/, ([, , code]) => markup`<code>${code.replace(/^ (.*\S.*) $/s, "$1")}</code>`],
    [/!\[[^\]]*\]\([^)]*\)/, () => ""],
    [
        /\[((?:[^[\]]|\[[^\]]*\])*)\]\(\s*((?:[^\s()]|\([^\s()]*\))*)(?:\s+"[^"]*")?\s*\)/,
        ([, text, to], in_) => link(to, text, in_),
    ],
    [/<((?:https?:\/\/|mailto:)[^\s<>]+)>/, ([, to], in_) => link(to, undefined, in_)],
    [/\bhttps?:\/\/[^\s<>()]*[^\s<>().,:;!?'"*_`]/, ([to], in_) => link(to, undefined, in_)],
    [/\*\*(?=\S)([^]*?\S)\*\*/, ([, text], in_) => markup`<strong>${inline(text, in_)}</strong>`],
    [/(?<!\w)__(?=\S)([^]*?\S)__(?!\w)/, ([, text], in_) => markup`<strong>${inline(text, in_)}</strong>`],
    [/\*(?=[^\s*])([^*]*[^\s*])\*/, ([, text], in_) => markup`<em>${inline(text, in_)}</em>`],
    [/(?<!\w)_(?=[^\s_])([^_]*[^\s_])_(?!\w)/, ([, text], in_) => markup`<em>${inline(text, in_)}</em>`],
    [/(?: {2,}|\\)\n/, () => markup`<br>`],
];

/** A piece of a line, or several, with what its signs mean. */
function inline(text, around) {
    const found = [];
    let rest = text;
    while (rest !== "") {
        const signs = SIGNS.flatMap(([pattern, make]) => {
            const match = pattern.exec(rest);
            return match ? [{ match, make }] : [];
        });
        if (signs.length === 0) break;
        const { match, make } = signs.reduce((first, next) => (next.match.index < first.match.index ? next : first));
        found.push(rest.slice(0, match.index), make(match, around));
        rest = rest.slice(match.index + match[0].length);
    }
    return [...found, rest];
}

/** A link leads to the web or to a mail. Any other address is a file of the plugin's, or none at all. */
function link(to, text, around) {
    const inside = text === undefined ? to.replace(/^mailto:/, "") : inline(text, { ...around, isLink: true });
    if (around.isLink) return inside;
    const isOutside = /^(https?:\/\/|mailto:)/i.test(to);
    const isFile = /^[\w][\w./ @+-]*(#[\w-]*)?$/.test(to) && !to.split("/").includes("..");
    if (!isOutside && !isFile) return inside;
    return markup`<a href="${isOutside ? to : `${around.base}/${to}`}">${inside}</a>`;
}
