// What the paths of folders say about each other.

/** The path of the folder that something is in: `C:\` for `C:\a`, and nothing for `C:\`. */
export function folderOf(path: string): string {
    const end = path.lastIndexOf("\\");
    if (end < 0 || end === path.length - 1) return "";
    return path.slice(0, end === 2 ? 3 : end);
}

/** Whether `path` is somewhere below the `folder`. */
export function isIn(path: string, folder: string): boolean {
    return path !== folder && path.startsWith(folder.endsWith("\\") ? folder : `${folder}\\`);
}

/**
 * Whether something is where programs and packages of others are installed. What looks like a project there belongs to
 * them, and what looks like a build came with them.
 */
export function isInstalled(path: string): boolean {
    return (
        /^.:\\(Windows|Program Files( \(x86\))?|ProgramData)(\\|$)/i.test(path) ||
        /\\(\.[^\\]*|AppData|node_modules|site-packages|scoop\\apps|pkg\\mod|resources\\app)(\\|$)/i.test(path)
    );
}

/** What something at `path` is called by whoever looks into the `folder`: `shop\server`. The folder itself has its name. */
export function from(folder: string, path: string): string {
    if (path !== folder) return path.slice(folder.length).replace(/^\\/, "");
    return path.slice(path.lastIndexOf("\\") + 1) || path;
}
