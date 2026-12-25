// The servers that addresses belong to, and whether two of them are in the same hands.

/** The server that a link leads to, be it one to a page or to somebody's mail, in small letters. */
export function hostOf(address: string): string {
    if (/^https?:/i.test(address)) return URL.parse(address)?.hostname ?? "";
    const plain = address.replace(/^mailto:([^?]*).*$/i, "$1").replaceAll("%40", "@");
    return plain.slice(plain.lastIndexOf("@") + 1).toLowerCase();
}

/** The server in the address of somebody's mail, in small letters. Anything can stand before its last "@". */
export const mailHostOf = (address: string): string => address.slice(address.lastIndexOf("@") + 1).toLowerCase();

/** Whether both belong to one owner, as "mail.example.co.uk" and "example.co.uk" do. */
export const haveSameOwner = (host: string, other: string): boolean => homeOf(host) === homeOf(other);

/** In some countries, what somebody owns stands below one of these: "example.co.uk". */
const BELOW_COUNTRY = ["ac", "co", "com", "edu", "go", "gob", "gov", "gv", "ne", "net", "or", "org"];

/** What the owner has of the name of a server. */
function homeOf(host: string): string {
    const parts = host.split(".");
    // Within a company there are servers with a single name.
    const [last, before = ""] = parts.toReversed();
    // A number says nothing of who else has a similar one.
    if (/^\d*$/.test(last)) return host;
    return parts.slice(last.length === 2 && BELOW_COUNTRY.includes(before) ? -3 : -2).join(".");
}
