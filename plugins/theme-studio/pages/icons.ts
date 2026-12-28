// The icons of folders and files that a drawing can take the place of.

import type { Sign } from "glint";

/** One of them: what a look calls the drawing for it, what the person calls it, and a sign that stands for it. */
export interface Icon {
    readonly name: string;
    readonly label: string;
    readonly sign: Sign;
}

/** That of all folders, and those of some alone. */
export const FOLDERS: readonly Icon[] = [
    { name: "folder", label: "All folders", sign: "folder" },
    { name: "folder-home", label: "Home", sign: "house" },
    { name: "folder-desktop", label: "Desktop", sign: "monitor" },
    { name: "folder-documents", label: "Documents", sign: "file-text" },
    { name: "folder-downloads", label: "Downloads", sign: "download" },
    { name: "folder-pictures", label: "Pictures", sign: "image" },
    { name: "folder-music", label: "Music", sign: "music" },
    { name: "folder-videos", label: "Videos", sign: "film" },
];

/** That of all files, and those of one kind alone. */
export const FILES: readonly Icon[] = [
    { name: "file", label: "All files", sign: "file" },
    { name: "file-image", label: "Pictures", sign: "file-image" },
    { name: "file-video", label: "Videos", sign: "file-play" },
    { name: "file-audio", label: "Music", sign: "file-headphone" },
    { name: "file-text", label: "Texts", sign: "file-text" },
    { name: "file-sheet", label: "Tables", sign: "file-spreadsheet" },
    { name: "file-slides", label: "Slides", sign: "presentation" },
    { name: "file-book", label: "Books", sign: "book-open" },
    { name: "file-archive", label: "Archives", sign: "file-archive" },
    { name: "file-code", label: "Code", sign: "file-code" },
    { name: "file-data", label: "Data", sign: "file-braces" },
    { name: "file-script", label: "Scripts", sign: "square-terminal" },
    { name: "file-settings", label: "Settings", sign: "file-cog" },
    { name: "file-font", label: "Fonts", sign: "file-type" },
    { name: "file-database", label: "Databases", sign: "database" },
    { name: "file-disc", label: "Disc images", sign: "disc" },
    { name: "file-key", label: "Keys", sign: "file-lock" },
    { name: "file-link", label: "Shortcuts", sign: "link" },
    { name: "file-app", label: "Apps", sign: "app-window" },
];
