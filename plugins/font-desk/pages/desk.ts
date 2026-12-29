// Sidebar "Font Desk" place (pin font folders, live catalog, Drop-to-Compare) and Ctrl+K `font` search.

import { type Content, find, folders, type Found, type Item, type Page, type Stay, ui } from "glint";
import { FONT_TYPES, readFontMetadata } from "../font/open.ts";
import { licenseLabel } from "../font/organize.ts";
import { say } from "../words.ts";
import { buildCompareContent, buildCompareView, gatherFontItems, type LoadedFont, loadFonts } from "./compare.ts";

type DeskTab = "catalog" | "folders";

/** Sidebar place entry for Font Desk. */
export async function fontDeskPlace(stay: Stay): Promise<() => Page> {
    let tab: DeskTab = "catalog";
    let savedFolders: Item[] = await folders.all();
    let loaded: LoadedFont[] = [];
    let failed = 0;
    let compareContent: (() => Content) | null = null;
    let droppedView: (() => Page) | null = null;

    async function reloadCatalog() {
        savedFolders = await folders.all();
        if (savedFolders.length === 0) {
            loaded = [];
            failed = 0;
            compareContent = null;
            return;
        }
        const items = await gatherFontItems(savedFolders, (text) => stay.progress(text), 80);
        const result = await loadFonts(items, stay.progress);
        loaded = result.loaded;
        failed = result.failed;
        compareContent = loaded.length > 0 ? buildCompareContent(stay, loaded, failed) : null;
    }

    await reloadCatalog();

    async function addFolder() {
        const picked = await folders.pick(say("Choose a font folder to add to Font Desk"));
        if (!picked) return;
        await reloadCatalog();
        stay.notify(say("Added {name} to Font Desk", { name: picked.name }));
    }

    async function removeFolder(folder: Item) {
        await folders.forget(folder);
        await reloadCatalog();
        stay.notify(say("Removed {name} from Font Desk", { name: folder.name }));
    }

    async function onDrop(items: Item[]) {
        const fontItems = await gatherFontItems(items, (text) => stay.progress(text), 60);
        if (fontItems.length === 0) {
            stay.notify(say("No readable font files were found here"));
            return;
        }
        const result = await loadFonts(fontItems, stay.progress);
        if (result.loaded.length === 0) {
            stay.notify(say("None of these font files could be read"));
            return;
        }
        droppedView = buildCompareView(stay, result.loaded, result.failed, () => {
            droppedView = null;
            stay.show();
        });
        stay.show();
    }

    return () => {
        if (droppedView) return droppedView();

        return ui.page(
            say("Font Desk"),
            ui.dropped(say("Compare these fonts"), onDrop, { types: FONT_TYPES }),
            ui.tabs<DeskTab>(
                tab,
                [
                    { value: "catalog", label: say("Catalog ({n})", { n: loaded.length }), icon: "type" },
                    { value: "folders", label: say("Folders ({n})", { n: savedFolders.length }), icon: "folder" },
                ],
                (value) => void (tab = value),
            ),
            tab === "catalog" &&
                (savedFolders.length === 0
                    ? [
                          ui.note(
                              say(
                                  "Add your font folders to browse, filter, and compare every font visually — or drop font files directly onto this page.",
                              ),
                              "info",
                          ),
                          ui.button(say("Add font folder…"), addFolder, { main: true, icon: "folder-plus" }),
                      ]
                    : compareContent
                      ? compareContent()
                      : ui.note(say("No readable font files were found in your saved folders."), "info")),
            tab === "folders" && [
                savedFolders.length === 0
                    ? ui.note(say("No font folders added yet."), "info")
                    : ui.table(
                          [
                              { title: say("Folder"), value: (folder: Item) => folder },
                              { title: say("Path"), value: (folder: Item) => folder.path },
                          ],
                          savedFolders,
                          {
                              id: "desk-folders",
                              item: (folder) => folder,
                              menu: [
                                  {
                                      label: say("Remove folder"),
                                      icon: "trash-2",
                                      danger: true,
                                      press: removeFolder,
                                  },
                              ],
                          },
                      ),
                [
                    ui.button(say("Add font folder…"), addFolder, { main: true, icon: "folder-plus" }),
                    savedFolders.length > 0 && ui.button(say("Refresh"), reloadCatalog, { icon: "refresh-cw" }),
                ],
            ],
        );
    };
}

/** Ctrl+K `font <query>` search across pinned Font Desk folders. */
export async function searchFonts(text: string): Promise<Found[]> {
    const query = text.trim().toLowerCase();
    const picked = await folders.all();
    const results: Found[] = [];

    for (const folder of picked) {
        if (results.length >= 25) break;
        for await (const item of find(folder, { types: FONT_TYPES })) {
            if (results.length >= 25) break;
            if (item.isFolder || item.isOnline || item.isLink) continue;
            try {
                const meta = await readFontMetadata(item);
                const haystack = `${meta.family} ${meta.subfamily} ${meta.foundry} ${licenseLabel(meta.licenseKind)} ${item.name}`.toLowerCase();
                if (query && !haystack.includes(query)) continue;
                results.push({
                    title: `${meta.family} — ${meta.subfamily}`,
                    detail: `${meta.format.toUpperCase()} · ${licenseLabel(meta.licenseKind)} · ${item.parent}`,
                    open: item,
                });
            } catch {
                // Skip unreadable font during quick search.
            }
        }
    }

    if (!query || "font desk catalog".includes(query) || results.length === 0) {
        results.push({
            title: say("Open Font Desk"),
            detail: say("Browse and compare fonts across your saved folders"),
            run: fontDeskPlace,
        });
    }
    return results;
}
