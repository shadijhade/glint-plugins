// The names and numbers by which HTML writes characters: "&eacute;" and "&#233;" are both "é".

import { textIn } from "../bytes/charsets.ts";

/** Those from 160 to 255, in their order. */
const LATIN = `nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3
    acute micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest Agrave Aacute Acirc Atilde Auml Aring
    AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times
    Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig agrave aacute acirc atilde auml aring aelig ccedil egrave eacute
    ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc
    uuml yacute thorn yuml`;

/** All others that HTML 4 has, and some newer ones that mail uses. */
const OTHERS = `amp & lt < gt > quot " apos ' OElig Œ oelig œ Scaron Š scaron š Yuml Ÿ fnof ƒ circ ˆ tilde ˜ Alpha Α
    Beta Β Gamma Γ Delta Δ Epsilon Ε Zeta Ζ Eta Η Theta Θ Iota Ι Kappa Κ Lambda Λ Mu Μ Nu Ν Xi Ξ Omicron Ο Pi Π Rho Ρ
    Sigma Σ Tau Τ Upsilon Υ Phi Φ Chi Χ Psi Ψ Omega Ω alpha α beta β gamma γ delta δ epsilon ε zeta ζ eta η theta θ
    iota ι kappa κ lambda λ mu μ nu ν xi ξ omicron ο pi π rho ρ sigmaf ς sigma σ tau τ upsilon υ phi φ chi χ psi ψ
    omega ω thetasym ϑ upsih ϒ piv ϖ ndash – mdash — lsquo ‘ rsquo ’ sbquo ‚ ldquo “ rdquo ” bdquo „ dagger † Dagger ‡
    bull • hellip … permil ‰ prime ′ Prime ″ lsaquo ‹ rsaquo › oline ‾ frasl ⁄ euro € image ℑ weierp ℘ real ℜ trade ™
    alefsym ℵ larr ← uarr ↑ rarr → darr ↓ harr ↔ crarr ↵ lArr ⇐ uArr ⇑ rArr ⇒ dArr ⇓ hArr ⇔ forall ∀ part ∂ exist ∃
    empty ∅ nabla ∇ isin ∈ notin ∉ ni ∋ prod ∏ sum ∑ minus − lowast ∗ radic √ prop ∝ infin ∞ ang ∠ and ∧ or ∨ cap ∩
    cup ∪ int ∫ there4 ∴ sim ∼ cong ≅ asymp ≈ ne ≠ equiv ≡ le ≤ ge ≥ sub ⊂ sup ⊃ nsub ⊄ sube ⊆ supe ⊇ oplus ⊕ otimes ⊗
    perp ⊥ sdot ⋅ lceil ⌈ rceil ⌉ lfloor ⌊ rfloor ⌋ lang ⟨ rang ⟩ loz ◊ spades ♠ clubs ♣ hearts ♥ diams ♦ check ✓
    checkmark ✓ star ☆ starf ★ phone ☎ num # dollar $ percnt % lpar ( rpar ) ast * plus + comma , period . sol / colon :
    semi ; equals = quest ? commat @ lsqb [ rsqb ] lbrack [ rbrack ] lowbar _ lbrace { rbrace } lcub { rcub } vert |
    verbar | grave \` excl ! bsol \\ Hat ^`;

/** Those that nobody sees. */
const UNSEEN = {
    ensp: "\u2002",
    emsp: "\u2003",
    thinsp: "\u2009",
    hairsp: "\u200a",
    numsp: "\u2007",
    zwnj: "\u200c",
    zwj: "\u200d",
    lrm: "\u200e",
    rlm: "\u200f",
    Tab: "\t",
    NewLine: "\n",
};

const CHARACTERS = new Map(Object.entries(UNSEEN));
for (const [at, name] of LATIN.split(/\s+/).entries()) CHARACTERS.set(name, String.fromCharCode(160 + at));
for (const [, name, character] of OTHERS.matchAll(/(\w+) (\S+)/g)) CHARACTERS.set(name, character);

/** These can stand there without a semicolon. */
const SHORT = new Set(["amp", "lt", "gt", "quot", ...LATIN.split(/\s+/)]);

/** The text with the characters that its names and numbers stand for. */
export function named(text: string): string {
    if (!text.includes("&")) return text;
    // In the address of a page, "&copy=2" is a value called "copy".
    const names = /&(?:#(\d{1,8}|x[\da-f]{1,8});?|([a-z][a-z\d]{1,20})(;|(?![=a-z\d])))/gi;
    return text.replace(names, (whole, number: string | undefined, name: string, end: string) => {
        if (number) return numbered(Number(/^x/i.test(number) ? `0${number.toLowerCase()}` : number));
        return (end || SHORT.has(name) ? CHARACTERS.get(name) : undefined) ?? whole;
    });
}

/** The character of a number. Those from 128 to 159 are none, and old programs wrote those of Windows there. */
function numbered(code: number): string {
    if (code >= 128 && code < 160) return textIn(Uint8Array.of(code), "windows-1252");
    const isCharacter = code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code < 0xe000);
    return isCharacter ? String.fromCodePoint(code) : "\ufffd";
}
