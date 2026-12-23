// The types that S3 is told of files, so that a browser shows them when somebody opens a link. It finds out none itself.

import type { Item } from "glint";

const TYPES: Record<string, string> = {
    avif: "image/avif",
    bmp: "image/bmp",
    css: "text/css",
    csv: "text/csv",
    gif: "image/gif",
    htm: "text/html",
    html: "text/html",
    ico: "image/x-icon",
    jpeg: "image/jpeg",
    jpg: "image/jpeg",
    js: "text/javascript",
    json: "application/json",
    m4a: "audio/mp4",
    md: "text/markdown",
    mjs: "text/javascript",
    mov: "video/quicktime",
    mp3: "audio/mpeg",
    mp4: "video/mp4",
    ogg: "audio/ogg",
    pdf: "application/pdf",
    png: "image/png",
    svg: "image/svg+xml",
    txt: "text/plain",
    wasm: "application/wasm",
    wav: "audio/wav",
    webm: "video/webm",
    webp: "image/webp",
    woff2: "font/woff2",
    xml: "application/xml",
    zip: "application/zip",
};

export const typeOf = ({ type }: Item) => TYPES[type] ?? "application/octet-stream";
