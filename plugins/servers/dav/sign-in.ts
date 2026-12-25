// The two ways to sign in that WebDAV servers ask for: Basic, which sends the password, and Digest, which proves that one
// knows it. https://www.rfc-editor.org/rfc/rfc7617 and https://www.rfc-editor.org/rfc/rfc7616.

import { hex } from "../bytes.ts";
import { say } from "../words.ts";
import { md5 } from "./md5.ts";

/** Makes the `Authorization` of a request: its method, and its address without the server. */
export type SignIn = (method: string, uri: string) => Promise<string>;

/** A text as headers have it, in which each letter is a byte of what it is in UTF-8. */
const inBytes = (text: string) => String.fromCharCode(...new TextEncoder().encode(text));

/** The hashes of Digest, by the names that servers have for them. */
const HASHES: Record<string, (bytes: Uint8Array<ArrayBuffer>) => Promise<string>> = {
    "SHA-256": async (bytes) => hex(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))),
    MD5: async (bytes) => md5(bytes),
};

/** A way to sign in: its name, and what the server says to it. */
const CHALLENGE = /([\w-]+)((?:\s+|\s*,\s*)[\w-]+\s*=\s*(?:"(?:[^"\\]|\\.)*"|[^\s,"]+))*/g;
const DETAIL = /([\w-]+)\s*=\s*(?:"((?:[^"\\]|\\.)*)"|([^\s,"]+))/g;

/** Signs in as the server asks for it in `WWW-Authenticate`. Where it takes both ways, the password stays here. */
export function signInFor(asked: string, user: string, password: string): SignIn {
    const ways = Array.from(asked.matchAll(CHALLENGE), ([all, name]) => {
        const details = all.matchAll(DETAIL).map(([, key, quoted, bare]): [string, string] => {
            return [key.toLowerCase(), quoted ?? bare];
        });
        return { name: name.toLowerCase(), details: Object.fromEntries(details) };
    });
    const digest = ways.find(({ name, details }) => name === "digest" && hashOf(details) && takesAuth(details));
    if (digest) return digestFor(digest.details, user, password);
    if (ways.some(({ name }) => name === "basic")) {
        const both = btoa(inBytes(`${user}:${password}`));
        return async () => `Basic ${both}`;
    }
    throw new Error(say("The server wants a way to sign in that this plugin doesn't have"));
}

const hashOf = ({ algorithm = "MD5" }: Record<string, string>) =>
    HASHES[algorithm.replace(/-sess$/i, "").toUpperCase()];

/** Whether a Digest is for the request alone. With `auth-int` it is for all that is sent along, too. */
const takesAuth = ({ qop }: Record<string, string>) => !qop || /(?:^|[\s,])auth(?:[\s,]|$)/i.test(qop);

/** What a text between quotes stands for. A `\` before any other sign is one itself, which the server didn't escape. */
const unquoted = (text: string) => text.replace(/\\(["\\])/g, "$1");

function digestFor(asked: Record<string, string>, user: string, password: string): SignIn {
    const { realm = "", nonce = "", opaque, algorithm, qop } = asked;
    const hash = (text: string) => hashOf(asked)(Uint8Array.from(text, (letter) => letter.charCodeAt(0)));
    const once = unquoted(nonce);
    let count = 0;
    return async (method, uri) => {
        count += 1;
        const nc = count.toString(16).padStart(8, "0");
        const cnonce = hex(crypto.getRandomValues(new Uint8Array(8)));
        const own = await hash(`${inBytes(user)}:${unquoted(realm)}:${inBytes(password)}`);
        const secret = algorithm?.toLowerCase().endsWith("-sess") ? await hash(`${own}:${once}:${cnonce}`) : own;
        const what = await hash(`${method}:${uri}`);
        // Old servers know no `qop`, and count nothing.
        const response = await hash(
            qop ? `${secret}:${once}:${nc}:${cnonce}:auth:${what}` : `${secret}:${once}:${what}`,
        );
        return [
            `Digest ${nameOf(user)}, realm="${realm}", nonce="${nonce}", uri="${uri}", response="${response}"`,
            algorithm && `algorithm=${algorithm}`,
            opaque !== undefined && `opaque="${opaque}"`,
            qop && `qop=auth, nc=${nc}, cnonce="${cnonce}"`,
        ]
            .filter(Boolean)
            .join(", ");
    };
}

/** The user's name as a header can have it, though there are other letters in it than those of ASCII. */
function nameOf(user: string): string {
    if (/^[\x20-\x7e]*$/.test(user)) return `username="${user.replace(/["\\]/g, "\\$&")}"`;
    return `username*=UTF-8''${encodeURIComponent(user)}`;
}
