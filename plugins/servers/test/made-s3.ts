// A service that speaks S3 and is made up. It takes only requests that are signed as they have to be.

import { signed } from "../s3/sign.ts";
import { filesOf, partOf, type Files, type Made } from "./made.ts";

const KEY = { id: "AKID", secret: "secret/+key", region: "eu-north-1" };
const BUCKET = "photos";

export interface MadeS3 extends Made {
    /** The parts of files that aren't whole yet, by the ids of their uploads. */
    parts: Map<string, Map<number, Uint8Array<ArrayBuffer>>>;
}

/**
 * A service with one bucket, which gives at most so many files `atOnce` in a list. An old one knows only the first
 * lists, and heeds no conditions.
 */
export function madeS3(texts: Record<string, string>, atOnce = 1000, isOld = false): MadeS3 {
    const files = filesOf(texts);
    const asked: string[] = [];
    const parts: MadeS3["parts"] = new Map();
    const access = { address: "https://s3.example.com", region: "", bucket: BUCKET, isOneBucket: false, keyId: KEY.id };
    return {
        server: { id: "s3", name: "Buckets", access: { kind: "s3", ...access } },
        secret: KEY.secret,
        files,
        asked,
        parts,
        async network(request) {
            const { pathname, search, searchParams } = new URL(request.url);
            asked.push(`${request.method} ${pathname}${decodeURIComponent(search)}`);
            const wrong = await whatIsWrong(request);
            if (wrong) return wrong;
            if (pathname === "/") return xml(BUCKETS);
            const [, bucket, ...names] = decodeURIComponent(pathname).split("/");
            if (bucket !== BUCKET) return refusal(404, "NoSuchBucket");
            const key = names.join("/");
            if (searchParams.has("list-type")) return xml(list(searchParams, files, atOnce, isOld));
            const isForNew = !isOld && request.headers.get("if-none-match") === "*";
            if (isForNew && files.has(key)) return refusal(412, "PreconditionFailed");
            const upload = searchParams.has("uploads") || searchParams.has("uploadId");
            return upload ? inParts(request, key, searchParams, files, parts) : answerTo(request, key, files);
        },
    };
}

const BUCKETS = `<ListAllMyBucketsResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><Buckets><Bucket><Name>${BUCKET}</Name><CreationDate>2026-12-23T08:15:00.000Z</CreationDate></Bucket></Buckets></ListAllMyBucketsResult>`;

const xml = (text: string) => new Response(`<?xml version="1.0" encoding="UTF-8"?>\n${text}`);

export const refusal = (status: number, code: string, more = "") =>
    new Response(`<?xml version="1.0"?><Error><Code>${code}</Code><Message>In its words</Message>${more}</Error>`, {
        status,
    });

/** What there is against a request: its signature, or a body without its length. */
async function whatIsWrong(request: Request): Promise<Response | undefined> {
    const { method, headers, url } = request;
    const said = headers.get("authorization") ?? "";
    const [, id, region, names] =
        /Credential=(\w+)\/\d+\/([^/]+)\/s3\/aws4_request, SignedHeaders=([^,]+)/.exec(said) ?? [];
    if (id !== KEY.id) return refusal(403, "InvalidAccessKeyId");
    if (region !== KEY.region) {
        return refusal(400, "AuthorizationHeaderMalformed", `<Region>${KEY.region}</Region>`);
    }
    const hasOwn = (name: string) =>
        name !== "host" && !name.startsWith("x-amz-date") && !name.startsWith("x-amz-content");
    const own = names
        .split(";")
        .filter(hasOwn)
        .map((name): [string, string] => [name, headers.get(name) ?? ""]);
    const when = headers.get("x-amz-date")?.replace(/^(....)(..)(..T..)(..)(..)Z$/, "$1-$2-$3:$4:$5Z") ?? "";
    const payload = headers.get("x-amz-content-sha256") ?? "";
    const right = await signed({ method, url, headers: Object.fromEntries(own) }, payload, KEY, new Date(when));
    if (said !== right.authorization) return refusal(403, "SignatureDoesNotMatch");
    if (method.startsWith("P") && !headers.has("content-length")) return refusal(411, "MissingContentLength");
    return undefined;
}

const escaped = (key: string) => encodeURIComponent(key).replaceAll("%2F", "/").replaceAll("%20", "+");

function list(query: URLSearchParams, files: Files, atOnce: number, isOld: boolean): string {
    const prefix = query.get("prefix") ?? "";
    const after = query.get(isOld ? "marker" : "continuation-token") ?? "";
    const isDeep = !query.has("delimiter");
    const found = new Map<string, string>();
    for (const key of [...files.keys()].sort()) {
        if (!key.startsWith(prefix)) continue;
        const [first] = /^[^/]*\//.exec(key.slice(prefix.length)) ?? [];
        const size = files.get(key)?.length;
        if (first && !isDeep) {
            const folder = prefix + first;
            found.set(folder, `<CommonPrefixes><Prefix>${escaped(folder)}</Prefix></CommonPrefixes>`);
        } else {
            found.set(
                key,
                `<Contents><Key>${escaped(key)}</Key><LastModified>2026-12-23T08:15:00.000Z</LastModified><Size>${size}</Size></Contents>`,
            );
        }
    }
    const left = [...found].filter(([key]) => key > after);
    const now = left.slice(0, atOnce);
    const hasMore = left.length > now.length;
    const last = now.at(-1)?.[0] ?? "";
    // The first lists name the last key only where they have folders.
    const next = !isOld
        ? `<NextContinuationToken>${last}</NextContinuationToken>`
        : isDeep
          ? ""
          : `<NextMarker>${escaped(last)}</NextMarker>`;
    const all = now.map(([, entry]) => entry).join("");
    const whole = `<IsTruncated>${hasMore}</IsTruncated>${hasMore ? next : ""}`;
    return `<ListBucketResult><EncodingType>url</EncodingType>${whole}${all}</ListBucketResult>`;
}

async function answerTo(request: Request, key: string, files: Files): Promise<Response> {
    const { method, headers } = request;
    const from = headers.get("x-amz-copy-source");
    if (method === "DELETE") {
        files.delete(key);
        return new Response(null, { status: 204 });
    }
    if (method === "PUT") {
        const source = from && files.get(decodeURIComponent(from).slice(BUCKET.length + 2));
        files.set(key, source || new Uint8Array(await request.arrayBuffer()));
        return xml("<CopyObjectResult/>");
    }
    const bytes = files.get(key);
    return bytes ? partOf(bytes, request) : refusal(404, "NoSuchKey");
}

async function inParts(
    request: Request,
    key: string,
    query: URLSearchParams,
    files: Files,
    parts: MadeS3["parts"],
): Promise<Response> {
    if (query.has("uploads")) {
        const id = `upload ${parts.size + 1}`;
        parts.set(id, new Map());
        return xml(`<InitiateMultipartUploadResult><UploadId>${id}</UploadId></InitiateMultipartUploadResult>`);
    }
    const id = query.get("uploadId") ?? "";
    const those = parts.get(id);
    if (!those) return refusal(404, "NoSuchUpload");
    if (request.method === "PUT") {
        const number = Number(query.get("partNumber"));
        those.set(number, new Uint8Array(await request.arrayBuffer()));
        return new Response(null, { headers: { etag: `"part ${number}"` } });
    }
    parts.delete(id);
    if (request.method === "DELETE") return new Response(null, { status: 204 });
    const wanted = (await request.text()).matchAll(/<PartNumber>(\d+)<\/PartNumber><ETag>"part \1"<\/ETag>/g);
    const all = Array.from(wanted, ([, number]) => those.get(Number(number)) ?? new Uint8Array());
    files.set(key, new Uint8Array(await new Blob(all).arrayBuffer()));
    return xml("<CompleteMultipartUploadResult/>");
}
