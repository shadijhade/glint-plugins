// The marketplace on this PC, with the plugins as they are in the folder now. A debug build of Glint reads it from
// there when GLINT_PLUGIN_MARKET has its address.

import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { readManifest } from "../../sdk/check/manifest.js";
import { textOf } from "../../sdk/check/text.js";
import { pagesIn, pluginsIn, release, revokedIn, siteOf } from "./market.js";

/** The site as it would be if all plugins in the repository at `root` were out, and installed as `counts` has it. */
export function siteNow(root, counts = {}) {
    const plugins = pluginsIn(root);
    const packages = new Map();
    const published = new Map();
    for (const [id, files] of plugins) {
        if (!files.has("plugin.json") || !files.has("README.md")) continue;
        const { manifest } = readManifest(textOf(files.get("plugin.json")) ?? "");
        if (!manifest?.version) continue;
        const { zip, record } = release(files, manifest, new Date().toISOString());
        packages.set(`packages/${id}-${manifest.version}.zip`, zip);
        const owner = manifest.author === "Glint" ? 1 : 2;
        published.set(id, { since: record.date, owner, releases: [record] });
    }
    const site = siteOf({
        plugins,
        published,
        revoked: revokedIn(root),
        pages: pagesIn(root),
        counts,
        glint: 1,
        addressOf: (id, version) => `packages/${id}-${version}.zip`,
    });
    return new Map([...site, ...packages]);
}

const TYPES = {
    html: "text/html; charset=utf-8",
    css: "text/css; charset=utf-8",
    js: "text/javascript; charset=utf-8",
    json: "application/json",
    svg: "image/svg+xml",
    png: "image/png",
    jpg: "image/jpeg",
    webp: "image/webp",
    md: "text/markdown; charset=utf-8",
    zip: "application/zip",
};

/**
 * Serves the marketplace of the repository at `root` on this PC alone. Each time the list or the page is asked for, all
 * of it is made anew. `say` hears of each request.
 */
export function serve(root, port, say = console.log, counts = {}) {
    let site = new Map();
    const server = createServer((request, answer) => {
        const path = decodeURIComponent(new URL(request.url, "http://localhost").pathname.slice(1));
        try {
            if (path === "index.json" || path === "" || path.endsWith("/")) site = siteNow(root, counts);
        } catch (error) {
            say(`The list can't be made: ${error.message}`);
        }
        const bytes = site.get(path === "" || path.endsWith("/") ? `${path}index.html` : path);
        const tag = bytes && `"${createHash("sha256").update(bytes).digest("hex").slice(0, 32)}"`;
        const isKept = tag !== undefined && request.headers["if-none-match"] === tag;
        const status = bytes === undefined ? 404 : isKept ? 304 : 200;
        say(`${status} ${path}`);
        const type = TYPES[path.includes(".") ? path.split(".").at(-1) : "html"] ?? "application/octet-stream";
        const headers = { "content-type": type, ...(tag && { etag: tag }) };
        answer.writeHead(status, headers).end(status === 200 ? bytes : undefined);
    });
    return new Promise((resolve, reject) => {
        server.on("error", reject);
        server.listen(port, "127.0.0.1", () => resolve(server));
    });
}
