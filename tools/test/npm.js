// A registry of npm that is made up, for tests.

import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";

const REGISTRY = "https://registry.npmjs.org/";

/** A tar of `files` as npm packs them: all of them in the folder `package`. */
function tarOf(files) {
    const parts = Object.entries(files).map(([path, text]) => {
        const [header, bytes] = [Buffer.alloc(512), Buffer.from(text)];
        header.write(`package/${path}`, 0);
        header.write(bytes.length.toString(8).padStart(11, "0"), 124);
        header.write("0", 156);
        header.write("ustar", 257);
        return Buffer.concat([header, bytes, Buffer.alloc((512 - (bytes.length % 512)) % 512)]);
    });
    return Buffer.concat([...parts, Buffer.alloc(1024)]);
}

/**
 * Answers as npm does, with these `packages`: their files by name and version. `isSpoilt` changes what is downloaded.
 */
export function npmOf(packages) {
    const get = async (address) => {
        const [name, version] = address
            .slice(REGISTRY.length)
            .replace(/\.tgz$/, "")
            .split("/");
        const files = packages[name]?.[version];
        if (!files) return new Response("", { status: 404 });
        const packed = gzipSync(tarOf(files));
        if (address.endsWith(".tgz")) {
            return new Response(get.isSpoilt ? Buffer.concat([packed, Buffer.from(" ")]) : packed);
        }
        const integrity = `sha512-${createHash("sha512").update(packed).digest("base64")}`;
        return Response.json({ dist: { tarball: `${REGISTRY}${name}/${version}.tgz`, integrity } });
    };
    return get;
}
