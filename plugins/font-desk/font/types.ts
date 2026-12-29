// Core data structures for Font Desk's binary parsers, SVG renderers, and pages.

export type FontFormat = "ttf" | "otf" | "ttc" | "otc" | "woff" | "woff2";

export type LicenseKind = "ofl" | "apache" | "mit" | "gpl" | "ubuntu" | "commercial" | "unknown";

export type FontClass = "sans" | "serif" | "mono" | "display" | "script" | "symbol" | "other";

export interface TableEntry {
    readonly tag: string;
    readonly offset: number;
    readonly length: number;
    readonly compLength?: number;
    /** WOFF2 table transform version (0..3). */
    readonly transform?: number;
}

export interface VariableAxis {
    readonly tag: string;
    readonly name: string;
    readonly min: number;
    readonly defaultValue: number;
    readonly max: number;
}

export interface VariableInstance {
    readonly name: string;
    readonly coordinates: readonly number[];
}

export interface ScriptCoverage {
    readonly id: string;
    readonly label: string;
    readonly found: number;
    readonly total: number;
    readonly percent: number;
}

export interface FontMetrics {
    readonly unitsPerEm: number;
    readonly ascender: number;
    readonly descender: number;
    readonly lineGap: number;
    readonly xHeight: number | null;
    readonly capHeight: number | null;
    readonly xMin: number;
    readonly yMin: number;
    readonly xMax: number;
    readonly yMax: number;
}

export interface FontMetadata {
    readonly format: FontFormat;
    readonly outlines: "truetype" | "cff" | "unknown";
    readonly faceIndex: number;
    readonly faceCount: number;
    readonly fileSize: number;
    readonly uncompressedSize: number;
    readonly family: string;
    readonly subfamily: string;
    readonly fullName: string;
    readonly postScriptName: string;
    readonly version: string;
    readonly designer: string;
    readonly foundry: string;
    readonly copyright: string;
    readonly licenseText: string;
    readonly licenseUrl: string;
    readonly licenseKind: LicenseKind;
    readonly weight: number;
    readonly widthClass: number;
    readonly isItalic: boolean;
    readonly isBold: boolean;
    readonly isMonospace: boolean;
    readonly isVariable: boolean;
    readonly fontClass: FontClass;
    readonly glyphCount: number;
    readonly metrics: FontMetrics;
    readonly axes: readonly VariableAxis[];
    readonly instances: readonly VariableInstance[];
    readonly features: readonly string[];
    readonly scripts: readonly ScriptCoverage[];
    readonly tables: readonly string[];
}

/** A single SVG path command in font design units (Y-up before rendering). */
export type PathOp =
    | { readonly op: "M"; readonly x: number; readonly y: number }
    | { readonly op: "L"; readonly x: number; readonly y: number }
    | { readonly op: "Q"; readonly cx: number; readonly cy: number; readonly x: number; readonly y: number }
    | {
          readonly op: "C";
          readonly c1x: number;
          readonly c1y: number;
          readonly c2x: number;
          readonly c2y: number;
          readonly x: number;
          readonly y: number;
      }
    | { readonly op: "Z" };

export interface GlyphOutline {
    readonly gid: number;
    readonly advanceWidth: number;
    readonly lsb: number;
    readonly xMin: number;
    readonly yMin: number;
    readonly xMax: number;
    readonly yMax: number;
    readonly ops: readonly PathOp[];
}

/** A parsed font face capable of fast metadata lookup, codepoint mapping, and on-demand glyph outline extraction. */
export interface ParsedFont {
    readonly meta: FontMetadata;
    /** Maps a Unicode codepoint to a glyph ID (0 = .notdef). */
    glyphId(codePoint: number): number;
    /** All mapped Unicode codepoints sorted ascending (capped for huge CJK fonts if needed). */
    codePoints(): readonly number[];
    /** Advance width in font units for glyph `gid`. */
    advanceWidth(gid: number): number;
    /** Extracts vector outline commands for glyph `gid`, or `null` for empty/missing glyphs. */
    outline(gid: number): GlyphOutline | null;
}

/** Well-known OpenType feature tags with concise English explanations. */
export const FEATURE_NAMES: Readonly<Record<string, string>> = {
    aalt: "All Alternates",
    calt: "Contextual Alternates",
    case: "Case-Sensitive Forms",
    c2sc: "Caps to Small Caps",
    dlig: "Discretionary Ligatures",
    frac: "Fractions",
    hist: "Historical Forms",
    hlig: "Historical Ligatures",
    kern: "Kerning",
    liga: "Standard Ligatures",
    lnum: "Lining Figures",
    locl: "Localized Forms",
    mark: "Mark Positioning",
    mkmk: "Mark-to-Mark Positioning",
    onum: "Oldstyle Figures",
    ordn: "Ordinals",
    pnum: "Proportional Figures",
    rlig: "Required Ligatures",
    salt: "Stylistic Alternates",
    sinf: "Scientific Inferiors",
    smcp: "Small Caps",
    subs: "Subscript",
    sups: "Superscript",
    swsh: "Swash",
    titl: "Titling",
    tnum: "Tabular Figures",
    zero: "Slashed Zero",
};
