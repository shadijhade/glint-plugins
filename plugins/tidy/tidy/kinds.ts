// Smart file classification for Windows folders: kinds, screenshots, paperwork, and unfinished downloads.

import type { Item } from "glint";
import { isProtectedFile } from "./safety.ts";
import type { FileKind } from "./types.ts";

const INSTALLER_EXTS = new Set([
    "exe", "msi", "msix", "msixbundle", "appx", "appxbundle", "iso", "img", "dmg", "pkg", "deb", "rpm", "cab",
    "msp", "vhd", "vhdx", "apk",
]);

const ARCHIVE_EXTS = new Set(["zip", "7z", "rar", "tar", "gz", "tgz", "xz", "bz2", "zst", "lz4", "lzma", "wim"]);

const PICTURE_EXTS = new Set([
    "jpg", "jpeg", "png", "webp", "gif", "bmp", "tif", "tiff", "heic", "heif", "avif", "jxl", "svg", "svgz",
    "ico", "cur", "psd", "psb", "ai", "eps", "fig", "xcf", "raw", "dng", "cr2", "cr3", "nef", "arw", "orf",
    "rw2", "raf",
]);

const VIDEO_EXTS = new Set([
    "mp4", "mkv", "mov", "webm", "avi", "wmv", "m4v", "flv", "ts", "mts", "m2ts", "3gp", "ogv",
]);

const AUDIO_EXTS = new Set([
    "mp3", "flac", "wav", "m4a", "m4b", "aac", "ogg", "oga", "opus", "wma", "aif", "aiff", "mid", "midi",
]);

const DOCUMENT_EXTS = new Set([
    "pdf", "doc", "docx", "xls", "xlsx", "xlsb", "ppt", "pptx", "odt", "ods", "odp", "rtf", "txt", "md",
    "markdown", "epub", "cbz", "cbr", "fb2", "mobi", "djvu", "pages", "numbers", "key", "eml", "msg", "ics",
    "vcf", "one",
]);

const CODE_EXTS = new Set([
    "ts", "tsx", "js", "jsx", "mjs", "cjs", "py", "rs", "cs", "go", "java", "kt", "cpp", "c", "h", "hpp",
    "swift", "rb", "php", "html", "htm", "css", "scss", "less", "vue", "svelte", "astro", "json", "jsonl",
    "ndjson", "yaml", "yml", "toml", "xml", "csv", "tsv", "sql", "sqlite", "sqlite3", "db", "parquet", "arrow",
    "sh", "ps1", "bat", "cmd", "log", "ini", "cfg", "conf", "diff", "patch", "sln", "csproj", "gradle",
]);

const ASSET_EXTS = new Set([
    "ttf", "otf", "woff", "woff2", "ttc", "stl", "obj", "3mf", "glb", "gltf", "fbx", "blend", "step", "stp",
    "gcode", "unitypackage", "ase", "aco", "gpl",
]);

const UNFINISHED_EXTS = new Set(["crdownload", "part", "opdownload", "partial", "download", "tmp", "temp"]);

/** Recognizes screenshots across Windows, macOS, phones, Snipping Tool, ShareX, and localized OS names. */
const SCREENSHOT_NAME = new RegExp(
    [
        "^screen[\\s_-]?shot",
        "^snip(?:ping)?[\\s_-]",
        "^capture(?:[\\s_-]|\\d|$)",
        "^greenshot",
        "^sharex",
        "^flameshot",
        "^lightshot",
        "^obraz\\s*ekranu",
        "^zrzut\\s*ekranu",
        "^bildschirmfoto",
        "^captura\\s*de\\s*(?:pantalla|tela)",
        "^ekran\\s*g[oö]r[uü]nt[uü]s[uü]",
        "^снимок\\s*экрана",
        "^لقطة\\s*شاشة",
        "^(?:屏幕截图|微信截图|微信图片|qq截图|截屏)",
    ].join("|"),
    "i",
);

/** Recognizes invoices, receipts, statements, contracts, boarding passes, and resumes across languages. */
const PAPERWORK_NAME = new RegExp(
    [
        "\\b(?:invoice|receipt|bill|billing|statement|tax|w-?2|1099|contract|agreement|lease|policy|warranty|" +
            "boarding[\\s_-]?pass|e-?ticket|itinerary|payslip|paystub|salary|payroll|resume|cv|quote|proposal|" +
            "order[\\s_-]?confirm|confirmation|reimbursement|expense|bank[\\s_-]?statement)\\b",
        "\\b(?:rechnung|quittung|beleg|vertrag|kontoauszug|steuer|lebenslauf)\\b",
        "\\b(?:factura|recibo|contrato|nomina|extracto|impuesto|boleto)\\b",
        "\\b(?:fatura|nota[\\s_-]?fiscal|comprovante|contrato|extrato|boleto|makbuz|s[oö]zle[sş]me)\\b",
        "\\b(?:faktura|rachunek|paragon|umowa|wyciag)\\b",
        "(?:счет|счёт|квитанция|чек|договор|накладная|выписка|билет)",
        "(?:فاتورة|إيصال|ايصال|عقد|كشف\\s*حساب|تذكرة|سيرة\\s*ذاتية)",
        "(?:发票|收据|账单|合同|对账单|机票|简历|报销)",
        "(?:חשבונית|קבלה|חוזה|כרטיס)",
    ].join("|"),
    "i",
);

/** Recognizes setup/installer archives (such as "app-setup-x64.zip"). */
const SETUP_ARCHIVE = /(?:^|[\s._-])(setup|installer|install|portable[-_\s]x(?:64|86)|win(?:64|32|x64))([\s._-]|$)/i;

/** Junk OS metadata files safe to recycle during cleanup (desktop.ini is intentionally excluded). */
const OS_JUNK_NAMES = new Set(["thumbs.db", ".ds_store", "ehthumbs.db", "ehthumbs_vista.db"]);

/** Whether `item` is an unfinished download, Office lock file, or OS thumbnail junk file. */
export function isUnfinishedOrTemp(item: Pick<Item, "name" | "type" | "isFolder">): boolean {
    if (item.isFolder || isProtectedFile(item.name)) return false;
    const lower = item.name.toLowerCase();
    if (OS_JUNK_NAMES.has(lower)) return true;
    if (item.name.startsWith("~$")) return true;
    return UNFINISHED_EXTS.has(item.type);
}

/** Whether `item` looks like a screenshot picture. */
export function isScreenshot(item: Pick<Item, "name" | "stem" | "type" | "isFolder">): boolean {
    if (item.isFolder || !PICTURE_EXTS.has(item.type)) return false;
    return SCREENSHOT_NAME.test(item.stem.trim());
}

/** Whether `item` looks like an invoice, receipt, contract, statement, or ticket. */
export function isPaperwork(item: Pick<Item, "name" | "stem" | "type" | "isFolder">): boolean {
    if (item.isFolder) return false;
    const isDocOrScan =
        item.type === "pdf" ||
        DOCUMENT_EXTS.has(item.type) ||
        item.type === "png" ||
        item.type === "jpg" ||
        item.type === "jpeg" ||
        item.type === "webp";
    // Treat underscores as word separators so names like "Acme_Invoice_2026.pdf" match cleanly.
    return isDocOrScan && PAPERWORK_NAME.test(item.stem.replaceAll("_", " "));
}

/** Primary category for an item, distinguishing screenshots, paperwork, and temp downloads first. */
export function classifyFile(item: Pick<Item, "name" | "stem" | "type" | "isFolder">): FileKind {
    if (item.isFolder) return "other";
    if (isUnfinishedOrTemp(item)) return "unfinished";
    if (isScreenshot(item)) return "screenshot";
    if (isPaperwork(item)) return "paperwork";
    if (INSTALLER_EXTS.has(item.type)) return "installer";
    if (ARCHIVE_EXTS.has(item.type) && SETUP_ARCHIVE.test(item.stem)) return "installer";
    if (ARCHIVE_EXTS.has(item.type)) return "archive";
    if (PICTURE_EXTS.has(item.type)) return "picture";
    if (VIDEO_EXTS.has(item.type)) return "video";
    if (AUDIO_EXTS.has(item.type)) return "audio";
    if (DOCUMENT_EXTS.has(item.type)) return "document";
    if (CODE_EXTS.has(item.type)) return "code";
    if (ASSET_EXTS.has(item.type)) return "asset";
    return "other";
}

/** Broad category without Downloads-specific Screenshot/Paperwork sub-buckets (used for "By kind"). */
export function broadKind(item: Pick<Item, "name" | "stem" | "type" | "isFolder">): FileKind {
    const kind = classifyFile(item);
    if (kind === "screenshot") return "picture";
    if (kind === "paperwork") return item.type === "pdf" || DOCUMENT_EXTS.has(item.type) ? "document" : "picture";
    return kind;
}

/** Whether `item` can be rendered visually by `item.picture()` for an agent to inspect. */
export function isVisualForAgent(item: Pick<Item, "type" | "isFolder">): boolean {
    if (item.isFolder) return false;
    return (
        item.type === "pdf" ||
        item.type === "jpg" ||
        item.type === "jpeg" ||
        item.type === "png" ||
        item.type === "webp" ||
        item.type === "gif" ||
        item.type === "bmp" ||
        item.type === "heic" ||
        item.type === "tif" ||
        item.type === "tiff"
    );
}

/** Whether `item` is likely UTF-8 text that an agent can safely peek into. */
export function isTextForAgent(item: Pick<Item, "type" | "isFolder">): boolean {
    if (item.isFolder) return false;
    if (CODE_EXTS.has(item.type) && !["sqlite", "sqlite3", "db", "parquet", "arrow"].includes(item.type)) {
        return true;
    }
    return ["txt", "md", "markdown", "rtf", "eml", "ics", "vcf", "svg"].includes(item.type);
}

/** Standard English folder name for each kind (overridden when a matching folder already exists). */
export const KIND_FOLDERS: Readonly<Record<FileKind, string>> = {
    screenshot: "Screenshots",
    paperwork: "Paperwork",
    installer: "Installers",
    archive: "Archives",
    picture: "Pictures",
    video: "Videos",
    audio: "Audio",
    document: "Documents",
    code: "Code & Data",
    asset: "Assets",
    unfinished: "Temp",
    other: "Other",
};

/** Exact copy-name patterns created by browsers and Windows Explorer, paired with the original base name. */
const COPY_SUFFIX_NUMBER = /^(.+?)\s*\((\d{1,3})\)$/;
const COPY_SUFFIX_DASH = /^(.+?)\s+-\s+Copy(?:\s*\(\d{1,3}\))?$/i;
const COPY_PREFIX = /^(?:Copy(?:\s*\(\d{1,3}\))?\s+of\s+)+(.+)$/i;

/**
 * If `item.name` looks like a browser or Explorer duplicate copy (such as `report (1).pdf` or `notes - Copy.txt`),
 * returns the candidate original filename (`report.pdf`, `notes.txt`); otherwise `null`.
 */
export function originalNameOfCopy(item: Pick<Item, "stem" | "type" | "isFolder">): string | null {
    if (item.isFolder) return null;
    const ext = item.type ? `.${item.type}` : "";
    const matchDash = COPY_SUFFIX_DASH.exec(item.stem);
    if (matchDash) return `${matchDash[1].trim()}${ext}`;
    const matchPrefix = COPY_PREFIX.exec(item.stem);
    if (matchPrefix) return `${matchPrefix[1].trim()}${ext}`;
    const matchNum = COPY_SUFFIX_NUMBER.exec(item.stem);
    if (matchNum) {
        const number = Number(matchNum[2]);
        // Avoid treating years like "Report (2026)" as duplicate copy counters.
        if (number >= 1 && number <= 99) return `${matchNum[1].trim()}${ext}`;
    }
    return null;
}
