// A WebDAV server that is made up. It answers as RFC 4918 has it, and as Apache does where that leaves it open.

import { md5 } from "../dav/md5.ts";
import { bytesOf, filesOf, partOf, type Files, type Made } from "./made.ts";

const ROOT = "/files/";

/** How a server has the person sign in, whose name is `me`. */
export type Asks = "Basic" | "Digest" | "nothing";

export function madeDav(texts: Record<string, string>, asks: Asks = "Basic"): Made {
    const files = filesOf(texts);
    const asked: string[] = [];
    return {
        server: {
            id: "dav",
            name: "Cloud",
            access: {
                kind: "webdav",
                address: `https://cloud.example.com${ROOT}`,
                user: asks === "nothing" ? "" : "me",
            },
        },
        secret: asks === "nothing" ? "" : "pä:ss",
        files,
        asked,
        async network(request) {
            const { pathname } = new URL(request.url);
            asked.push(`${request.method} ${pathname}`);
            if (asks !== "nothing" && !isSignedIn(request, asks)) return wants(asks);
            return answerTo(request, decodeURIComponent(pathname.slice(ROOT.length)), files);
        },
    };
}

const wants = (asks: Asks) =>
    new Response("", {
        status: 401,
        headers: {
            "www-authenticate":
                asks === "Basic"
                    ? 'Basic realm="Cloud", charset="UTF-8"'
                    : 'Digest realm="Cloud", nonce="n1", qop="auth"',
        },
    });

function isSignedIn({ headers, method }: Request, asks: Asks): boolean {
    const said = headers.get("authorization") ?? "";
    if (asks === "Basic") return said === `Basic ${btoa(String.fromCharCode(...bytesOf("me:pä:ss")))}`;
    const detail = (name: string) => new RegExp(`\\b${name}="?([^",]*)`).exec(said)?.[1] ?? "";
    const [own, what] = ["me:Cloud:pä:ss", `${method}:${detail("uri")}`].map((text) => md5(bytesOf(text)));
    const all = [own, "n1", detail("nc"), detail("cnonce"), "auth", what].join(":");
    return said.startsWith("Digest ") && detail("response") === md5(bytesOf(all));
}

const nothing = (status: number) => new Response(null, { status });

/** The files and folders at `path` and below it. */
const below = (files: Files, path: string) =>
    [...files.keys()].filter(
        (name) => name === path || name.startsWith(path === "" || path.endsWith("/") ? path : `${path}/`),
    );

const folderOf = (path: string) => path.replace(/[^/]*\/?$/, "");
const isThere = (files: Files, path: string) => path === "" || below(files, path.replace(/\/$/, "")).length > 0;

async function answerTo(request: Request, path: string, files: Files): Promise<Response> {
    const { method, headers } = request;
    if (method === "MKCOL") {
        if (isThere(files, path)) return nothing(405);
        if (!isThere(files, folderOf(path))) return nothing(409);
        files.set(path, new Uint8Array());
        return nothing(201);
    }
    if (method === "PUT") return put(request, path, files);
    if (!isThere(files, path)) return nothing(404);
    if (method === "PROPFIND") return list(path, files);
    if (method === "GET") return partOf(files.get(path) ?? new Uint8Array(), request);
    if (method === "DELETE") {
        for (const name of below(files, path)) files.delete(name);
        return nothing(204);
    }
    if (method !== "MOVE") return nothing(405);
    const to = decodeURIComponent(new URL(headers.get("destination") ?? "").pathname.slice(ROOT.length));
    if (isThere(files, to) && headers.get("overwrite") === "F") return nothing(412);
    for (const name of below(files, path)) {
        files.set(to + name.slice(path.length), files.get(name) ?? new Uint8Array());
        files.delete(name);
    }
    return nothing(201);
}

async function put(request: Request, path: string, files: Files): Promise<Response> {
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (request.headers.get("content-length") !== String(bytes.length)) return nothing(411);
    if (!isThere(files, folderOf(path))) return nothing(409);
    if (files.has(path) && request.headers.get("if-none-match") === "*") return nothing(412);
    files.set(path, bytes);
    return nothing(201);
}

/** What is right in the folder at `path`, and that itself. */
function list(path: string, files: Files): Response {
    const depth = path.length;
    const children = below(files, path).map((name) => /^[^/]*\/?/.exec(name.slice(depth))?.[0] ?? "");
    const responses = [...new Set(["", ...children])].map((name) => {
        const bytes = files.get(path + name);
        const isFolder = name === "" || name.endsWith("/");
        const properties = isFolder
            ? "<D:resourcetype><D:collection/></D:resourcetype>"
            : `<D:resourcetype/><D:getcontentlength>${bytes?.length}</D:getcontentlength>`;
        const address = (ROOT + path + name).split("/").map(encodeURIComponent).join("/");
        return `<D:response><D:href>${address}</D:href><D:propstat><D:prop>${properties}<D:getlastmodified>Wed, 23 Dec 2026 08:15:00 GMT</D:getlastmodified></D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response>`;
    });
    const all = `<?xml version="1.0"?><D:multistatus xmlns:D="DAV:">${responses.join("")}</D:multistatus>`;
    return new Response(all, { status: 207, headers: { "content-type": "application/xml" } });
}
