// The Glint on this PC: taking a plugin from it that was made there, and having it run one from this repository.

import { existsSync, lstatSync, mkdirSync, readlinkSync, rmSync, symlinkSync } from "node:fs";
import { join, resolve } from "node:path";
import process from "node:process";
import { filesIn } from "../../sdk/check/folder.js";
import { forRepository, putInto } from "./submission.js";

/** Where Glint has its plugins on this PC. */
export const glintsFolder = () => join(process.env.APPDATA ?? "", "com.shado.shadui-ripgrep", "plugins");

/** Whether the plugin at `folder` is one that Glint only has a link to, and where that leads. */
function linkAt(folder) {
    const isLink = lstatSync(folder, { throwIfNoEntry: false })?.isSymbolicLink();
    return isLink ? resolve(readlinkSync(folder)) : undefined;
}

/**
 * Takes the plugin `id` from the Glint on this PC into the repository at `root`, without what is for its maker alone.
 */
export function take(root, id, plugins = glintsFolder()) {
    const [from, folder] = [join(plugins, id), resolve(root, "plugins", id)];
    if (!existsSync(join(from, "plugin.json"))) {
        throw new Error(`Glint has no plugin called ${id}. It would be ${from}`);
    }
    if (linkAt(from) === folder) throw new Error(`Glint has ${id} from here already`);
    putInto(folder, forRepository(filesIn(from, { isHome: true }).files));
}

/**
 * Has the Glint on this PC take the plugin `id` from the repository at `root`, or no longer when it does. Whatever is
 * changed in the folder counts from the next command on. Gives whether it takes it now.
 */
export function tryOut(root, id, plugins = glintsFolder()) {
    const folder = resolve(root, "plugins", id);
    if (!existsSync(join(folder, "plugin.json"))) throw new Error(`plugins/${id} isn't there`);
    const link = join(plugins, id);
    if (linkAt(link) === folder) {
        rmSync(link);
        return false;
    }
    if (existsSync(link)) {
        throw new Error(
            `Glint has another plugin called ${id} already. Remove it there first: Plugin marketplace, Installed`,
        );
    }
    mkdirSync(plugins, { recursive: true });
    symlinkSync(folder, link, "junction");
    return true;
}
