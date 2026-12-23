// HTML for the pages on the web. What comes from a plugin can be a stranger's, so all that is put in is text, unless it
// was made here.

class Html {
    constructor(text) {
        this.text = text;
    }

    toString() {
        return this.text;
    }
}

/** `text` as HTML has it. */
const escaped = (text) => String(text).replace(/[&<>"']/g, (sign) => `&#${sign.charCodeAt(0)};`);

function put(value) {
    if (value instanceof Html) return value.text;
    if (Array.isArray(value)) return value.map(put).join("");
    return value === undefined || value === false ? "" : escaped(value);
}

/**
 * A piece of HTML. Values are put in as text, pieces as they are, and lists one after the other. (It isn't called `html`:
 * prettier would write what is in it anew, and each blank counts.)
 */
export const markup = (texts, ...values) =>
    new Html(texts.map((text, at) => (at === 0 ? text : `${put(values[at - 1])}${text}`)).join(""));

/** The `page` with `values` in the places of `{{their names}}`. */
export function filled(page, values) {
    return page.replace(/\{\{(\w+)\}\}/g, (_, name) => {
        if (!Object.hasOwn(values, name)) throw new Error(`There is nothing for {{${name}}}`);
        return put(values[name]);
    });
}
