// ISO 639-1, ISO 639-2/B, ISO 639-2/T, and BCP-47 language normalization and display names.

import { app } from "glint";

/** Maps ISO 639-2 (both bibliographic and terminologic) and common aliases to ISO 639-1 two-letter tags. */
const ISO2_TO_ISO1: Record<string, string> = {
    afr: "af",
    alb: "sq",
    sqi: "sq",
    amh: "am",
    ara: "ar",
    arm: "hy",
    hye: "hy",
    aze: "az",
    baq: "eu",
    eus: "eu",
    bel: "be",
    ben: "bn",
    bos: "bs",
    bul: "bg",
    bur: "my",
    mya: "my",
    cat: "ca",
    chi: "zh",
    zho: "zh",
    hrv: "hr",
    scr: "hr",
    cze: "cs",
    ces: "cs",
    dan: "da",
    dut: "nl",
    nld: "nl",
    eng: "en",
    est: "et",
    fin: "fi",
    fre: "fr",
    fra: "fr",
    geo: "ka",
    kat: "ka",
    ger: "de",
    deu: "de",
    gre: "el",
    ell: "el",
    guj: "gu",
    heb: "he",
    hin: "hi",
    hun: "hu",
    ice: "is",
    isl: "is",
    ind: "id",
    gle: "ga",
    ita: "it",
    jpn: "ja",
    kan: "kn",
    kaz: "kk",
    khm: "km",
    kor: "ko",
    kur: "ku",
    lav: "lv",
    lit: "lt",
    mac: "mk",
    mkd: "mk",
    may: "ms",
    msa: "ms",
    mal: "ml",
    mar: "mr",
    mon: "mn",
    nep: "ne",
    nor: "no",
    nob: "nb",
    nno: "nn",
    per: "fa",
    fas: "fa",
    pol: "pl",
    por: "pt",
    pan: "pa",
    rum: "ro",
    ron: "ro",
    rus: "ru",
    srp: "sr",
    scc: "sr",
    sin: "si",
    slo: "sk",
    slk: "sk",
    slv: "sl",
    spa: "es",
    swa: "sw",
    swe: "sv",
    tgl: "tl",
    tam: "ta",
    tel: "te",
    tha: "th",
    tur: "tr",
    ukr: "uk",
    urd: "ur",
    uzb: "uz",
    vie: "vi",
    wel: "cy",
    cym: "cy",
};

const IGNORED = new Set(["und", "zxx", "mis", "mul", "none", "unknown", ""]);

/** Normalizes a raw container language code (e.g. "eng", "ger", "zh-Hans", "pt-BR") to a clean BCP-47 tag. */
export function normalizeLanguage(raw?: string): string | undefined {
    if (!raw) return undefined;
    const cleaned = raw.trim().replaceAll("_", "-");
    if (!cleaned) return undefined;
    const lower = cleaned.toLowerCase();
    if (IGNORED.has(lower)) return undefined;
    const [primary, ...rest] = lower.split("-");
    const mapped = ISO2_TO_ISO1[primary] ?? primary;
    if (!/^[a-z]{2,3}$/.test(mapped)) return undefined;
    if (rest.length === 0) return mapped;
    const suffix = rest
        .map((part) => (part.length === 2 ? part.toUpperCase() : part.length === 4 ? titleCase(part) : part))
        .join("-");
    return `${mapped}-${suffix}`;
}

function titleCase(word: string): string {
    return word.length > 0 ? word[0].toUpperCase() + word.slice(1) : word;
}

/** Short uppercase code for compact badges and columns, e.g. "EN", "AR", "ZH-CN". */
export function shortLanguage(code?: string): string | undefined {
    const norm = normalizeLanguage(code);
    return norm ? norm.toUpperCase() : undefined;
}

const displayNamesCache = new Map<string, Intl.DisplayNames>();

function displayNamesFor(locale: string): Intl.DisplayNames | undefined {
    let instance = displayNamesCache.get(locale);
    if (!instance) {
        try {
            instance = new Intl.DisplayNames([locale], { type: "language" });
            displayNamesCache.set(locale, instance);
        } catch {
            return undefined;
        }
    }
    return instance;
}

/** Human-readable localized language name, e.g. "English", "Arabic", "Japanese". */
export function languageLabel(code?: string): string | undefined {
    const norm = normalizeLanguage(code);
    if (!norm) return undefined;
    const names = displayNamesFor(app.language || "en");
    try {
        const label = names?.of(norm);
        if (label && label.toLowerCase() !== norm.toLowerCase()) return label;
    } catch {
        // Fall through to uppercase tag.
    }
    return norm.toUpperCase();
}

/** Decodes ISO BMFF packed 15-bit language code (3 x 5-bit ASCII offsets from 0x60). */
export function decodePackedIsoLanguage(packed: number): string | undefined {
    const c1 = ((packed >> 10) & 0x1f) + 0x60;
    const c2 = ((packed >> 5) & 0x1f) + 0x60;
    const c3 = (packed & 0x1f) + 0x60;
    if (c1 < 0x61 || c1 > 0x7a || c2 < 0x61 || c2 > 0x7a || c3 < 0x61 || c3 > 0x7a) return undefined;
    return normalizeLanguage(String.fromCharCode(c1, c2, c3));
}
