// Tests S3: its signature, how its answers are read, large files in parts, and links.

import assert from "node:assert/strict";
import { test } from "node:test";
import { itemAt } from "glint";
import { startGlint } from "glint/test";
import manifest from "../plugin.json" with { type: "json" };
import plugin from "../main.ts";
import type { Entry } from "../remote.ts";
import { s3Of } from "../s3/s3.ts";
import { hashOf, openAddress, queryOf, signed } from "../s3/sign.ts";
import type { S3 } from "../server.ts";
import { madeS3, refusal } from "./made-s3.ts";
import { bytesOf, manyBytes, names, open, openPlace, startWith, textsOf, tick } from "./made.ts";

// What Amazon gives as examples of its signatures, all with this key:
// https://docs.aws.amazon.com/AmazonS3/latest/API/sig-v4-header-based-auth.html

const KEY = { id: "AKIAIOSFODNN7EXAMPLE", secret: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY", region: "us-east-1" };
const NOW = new Date("2013-05-24T00:00:00Z");
const HOST = "https://examplebucket.s3.amazonaws.com";

async function signatureOf(method: string, path: string, headers: Record<string, string> = {}, body = "") {
    const all = await signed({ method, url: HOST + path, headers }, await hashOf(bytesOf(body)), KEY, NOW);
    return all.authorization.split("Signature=")[1];
}

test("Requests are signed as in Amazon's examples", async () => {
    assert.equal(
        await signatureOf("GET", "/test.txt", { range: "bytes=0-9" }),
        "f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41",
    );
    assert.equal(
        await signatureOf(
            "PUT",
            "/test%24file.text",
            { date: "Fri, 24 May 2013 00:00:00 GMT", "x-amz-storage-class": "REDUCED_REDUNDANCY" },
            "Welcome to Amazon S3.",
        ),
        "98ad721746da40c64f1a55b78f14c238d841ea1380cd77a1b5971af0ece108bd",
    );
    assert.equal(
        await signatureOf("GET", `/?${queryOf({ lifecycle: "" })}`),
        "fea454ca298b7da1c68078a5d1bdbfbbe0d65c699e0f91ac7a200a0136783543",
    );
    assert.equal(
        await signatureOf("GET", `/?${queryOf({ prefix: "J", "max-keys": "2" })}`),
        "34b48302e7b5fa45bde8084f4b7868a86f0a534bc59db6670ed5711ef69dc6f7",
    );
});

test("An address that everybody can open is signed as in Amazon's example", async () => {
    assert.equal(
        await openAddress(`${HOST}/test.txt`, KEY, 86400, NOW),
        `${HOST}/test.txt?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=AKIAIOSFODNN7EXAMPLE%2F20130524%2Fus-east-1%2Fs3%2Faws4_request&X-Amz-Date=20130524T000000Z&X-Amz-Expires=86400&X-Amz-SignedHeaders=host&X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404`,
    );
});

const ACCESS: S3 = {
    kind: "s3",
    address: "https://s3.example.com",
    region: "",
    bucket: "photos",
    isOneBucket: false,
    keyId: "AKID",
};

/** A bucket on a service that gives each request the same `answer`, and what it was asked for. */
async function serviceWith(answer: (request: Request) => Response, access: Partial<S3> = {}) {
    const all = { ...ACCESS, ...access };
    const asked: Request[] = [];
    const network = (request: Request) => {
        asked.push(request);
        return answer(request);
    };
    await startGlint({ plugin, manifest, servers: [all.address], network });
    return { asked, remote: s3Of("s3", all, "secret", async (work) => void (await work())) };
}

const listed = async (all: AsyncIterable<Entry[]>) => (await Array.fromAsync(all)).flat();

const NO_FILES = "<ListBucketResult></ListBucketResult>";

test("The region of a signature is that in the address, or what most services take", async () => {
    const regions = {
        "https://s3.eu-central-1.amazonaws.com": "eu-central-1",
        "https://photos.s3.us-west-2.amazonaws.com": "us-west-2",
        "https://s3-us-west-2.amazonaws.com": "us-west-2",
        "https://s3.dualstack.eu-west-1.amazonaws.com": "eu-west-1",
        "https://s3.amazonaws.com": "us-east-1",
        "https://s3.us-west-004.backblazeb2.com": "us-west-004",
        "https://0a1b2c.r2.cloudflarestorage.com": "auto",
        "https://nas.local:9000": "us-east-1",
    };
    for (const [address, region] of Object.entries(regions)) {
        const { remote, asked } = await serviceWith(() => new Response(NO_FILES), { address });
        await listed(remote.list("photos/"));
        assert.match(asked[0].headers.get("authorization") ?? "", new RegExp(`/${region}/s3/aws4_request`), address);
    }
    const { remote, asked } = await serviceWith(() => new Response(NO_FILES), { region: "mars-1" });
    await listed(remote.list("photos/"));
    assert.match(asked[0].headers.get("authorization") ?? "", /\/mars-1\/s3\/aws4_request/);
});

test("When a service says that its region is another one, it is asked again with that", async () => {
    const inWords = "The authorization header is malformed; the region 'us-east-1' is wrong; expecting 'eu-west-3'";
    const old = `<Error><Code>AuthorizationHeaderMalformed</Code><Message>${inWords}</Message></Error>`;
    const answer = ({ headers }: Request) =>
        headers.get("authorization")?.includes("/eu-west-3/")
            ? new Response(NO_FILES)
            : new Response(old, { status: 400 });
    const { remote, asked } = await serviceWith(answer);
    await listed(remote.list("photos/"));
    await listed(remote.list("photos/"));
    assert.equal(asked.length, 3);
});

test("A service that wants yet another region each time isn't asked for ever", async () => {
    const { remote, asked } = await serviceWith(() =>
        refusal(400, "AuthorizationHeaderMalformed", "<Region>elsewhere-1</Region>"),
    );
    await assert.rejects(listed(remote.list("photos/")), /The service didn't do it: In its words/);
    assert.equal(asked.length, 2);
});

test("Without a key, a request isn't signed", async () => {
    const { remote, asked } = await serviceWith(() => new Response(NO_FILES), { keyId: "" });
    await listed(remote.list("photos/"));
    assert.equal(asked[0].headers.get("authorization"), null);
    const file = { name: "a b.txt", path: "photos/a b.txt", isFolder: false };
    assert.equal(await remote.linkTo?.(file, 60), "https://s3.example.com/photos/a%20b.txt");
});

test("The list of a folder is read as Amazon writes it", async () => {
    const amazon = `<?xml version="1.0" encoding="UTF-8"?>
<ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><Name>photos</Name><Prefix>2026/</Prefix><KeyCount>4</KeyCount><MaxKeys>1000</MaxKeys><Delimiter>/</Delimiter><EncodingType>url</EncodingType>
<IsTruncated>false</IsTruncated>
<Contents><Key>2026/</Key><LastModified>2026-02-03T10:20:30.000Z</LastModified><ETag>&quot;d41d8cd98f00b204e9800998ecf8427e&quot;</ETag><Size>0</Size><StorageClass>STANDARD</StorageClass></Contents>
<Contents><Key>2026/a+b%2Bc+%281%29.jpg</Key><LastModified>2026-02-03T10:20:31.000Z</LastModified><ETag>&quot;0cc175b9c0f1b6a831c399e269772661&quot;</ETag><Size>12345678901</Size><StorageClass>STANDARD</StorageClass></Contents>
<CommonPrefixes><Prefix>2026/gr%C3%BC%C3%9Fe/</Prefix></CommonPrefixes>
<CommonPrefixes><Prefix>2026//</Prefix></CommonPrefixes></ListBucketResult>`;
    const { remote, asked } = await serviceWith(() => new Response(amazon));
    assert.deepEqual(await listed(remote.list("photos/2026/")), [
        { name: "grüße", path: "photos/2026/grüße/", isFolder: true },
        { name: "/", path: "photos/2026//", isFolder: true },
        {
            name: "a b+c (1).jpg",
            path: "photos/2026/a b+c (1).jpg",
            isFolder: false,
            size: 12345678901,
            modified: new Date("2026-02-03T10:20:31Z"),
        },
    ]);
    const { pathname, searchParams } = new URL(asked[0].url);
    assert.equal(pathname, "/photos");
    assert.equal(searchParams.get("prefix"), "2026/");
});

test("The list of a folder is read as services write it that can't encode names", async () => {
    const fileFor = (key: string) =>
        `<Contents><Key>${key}</Key><LastModified>2026-02-03T10:20:31Z</LastModified><Size>3</Size></Contents>`;
    const plain = `<ListBucketResult>${fileFor("a+b%20&amp;c.txt")}${fileFor(" a.txt ")}</ListBucketResult>`;
    const { remote } = await serviceWith(() => new Response(plain));
    assert.deepEqual(
        (await listed(remote.list("photos/"))).map(({ path }) => path),
        ["photos/a+b%20&c.txt", "photos/ a.txt "],
    );
});

test("A file whose size the service doesn't say isn't taken for an empty one", async () => {
    const list = "<ListBucketResult><Contents><Key>a.txt</Key></Contents></ListBucketResult>";
    const { remote } = await serviceWith(({ url }) => new Response(url.endsWith("/a.txt") ? "a text" : list));
    const [file] = await listed(remote.list("photos/"));
    assert.equal(file.size, undefined);
    assert.deepEqual(await Array.fromAsync(remote.read(file)), [bytesOf("a text")]);
});

test("Where there is no bucket yet, the list is empty, however the service writes that", async () => {
    for (const buckets of ["<Buckets></Buckets>", "<Buckets/>", ""]) {
        const list = `<ListAllMyBucketsResult><Owner><ID>1</ID></Owner>${buckets}</ListAllMyBucketsResult>`;
        const { remote } = await serviceWith(() => new Response(list), { bucket: "" });
        assert.deepEqual(await listed(remote.list("")), [], buckets);
    }
});

test("A folder comes whole though the service gives only some files at once", async () => {
    const texts = Object.fromEntries(Array.from({ length: 7 }, (_, at) => [`${at}.txt`, ""]));
    const server = madeS3({ ...texts, "deep/a.txt": "" }, 3);
    const page = await openPlace(await startWith(server));
    assert.deepEqual(names(page), ["deep", ...Object.keys(texts)]);
    assert.equal(server.asked.filter((request) => request.includes("continuation-token")).length, 2);
    const told = [3, 6, 8].map((n) => ({ text: `${n} files and folders so far` }));
    assert.deepEqual(page.progress, told);
});

test("A folder comes whole from an older service too, which goes on after a name", async () => {
    const names7 = Array.from({ length: 7 }, (_, at) => `a ${at}+b.txt`);
    const texts = names7.flatMap((name) => [name, `deep/${name}`]);
    const server = madeS3(Object.fromEntries(texts.map((name) => [name, ""])), 3, true);
    const page = await openPlace(await startWith(server));
    assert.deepEqual(names(page), ["deep", ...names7]);
    // What is in a folder at any depth has no folders in its list, and then the service doesn't name the last key.
    await tick(page, "deep");
    await page.press("Rename…");
    await page.fill("Name", "low");
    await page.press("Rename");
    const moved = [...server.files.keys()].filter((key) => key.includes("/")).sort();
    assert.deepEqual(
        moved,
        names7.map((name) => `low/${name}`),
    );
});

test("Where the address is that of one bucket, its name stands in no path", async () => {
    const server = madeS3({ "docs/a.txt": "a" });
    const { access } = server.server;
    assert.ok(access.kind === "s3");
    Object.assign(access, { address: "https://photos.s3.example.com", isOneBucket: true });
    const { network } = server;
    const paths: string[] = [];
    server.network = (request) => {
        const url = new URL(request.url);
        paths.push(url.pathname);
        const from = request.headers.get("x-amz-copy-source");
        if (from) assert.equal(from, "/photos/docs/a.txt");
        return network === undefined ? Promise.reject(url) : answersAt(request, network);
    };
    const page = await openPlace(await startWith(server));
    await open(page, "docs");
    await tick(page, "a.txt");
    await page.press("Rename…");
    await page.fill("Name", "b.txt");
    await page.press("Rename");
    assert.deepEqual(names(page), ["b.txt"]);
    assert.ok(paths.includes("/docs/b.txt"));
    assert.ok(!paths.some((path) => path.startsWith("/photos")));
    assert.deepEqual(textsOf(server.files), { "docs/b.txt": "a" });
});

/** Has the service that has all buckets answer a request that was for one of them. Its signature isn't looked at. */
async function answersAt(request: Request, network: (request: Request) => Promise<Response>): Promise<Response> {
    const { pathname, search } = new URL(request.url);
    const url = `https://s3.example.com/photos${pathname === "/" ? "" : pathname}${search}`;
    const key = { id: "AKID", secret: "secret/+key", region: "eu-north-1" };
    const kept = ["content-type", "x-amz-copy-source"].flatMap((name) => {
        const value = request.headers.get(name);
        return value === null ? [] : [[name, value]];
    });
    const body = await request.arrayBuffer();
    const payload = request.headers.get("x-amz-content-sha256") ?? "";
    const headers = await signed({ method: request.method, url, headers: Object.fromEntries(kept) }, payload, key);
    const length = { "content-length": String(body.byteLength) };
    const hasBody = request.method !== "GET" && request.method !== "HEAD";
    return network(
        new Request(url, { method: request.method, headers: { ...headers, ...length }, body: hasBody ? body : null }),
    );
}

test("A link holds for a day, or as long as the person says", async () => {
    const glint = await startWith(madeS3({ "a.txt": "a" }));
    const page = await openPlace(glint);
    await page.tick(0);
    await page.press("Copy a link…");
    assert.equal(page.title, "A link to “a.txt”");
    await page.press("Copy");
    assert.deepEqual(page.notices, ["The link is copied"]);
    for (const time of ["1 hour", "1 day", "7 days"]) {
        await page.press("Copy a link…");
        await page.fill("It holds for", time);
        await page.press("Copy");
    }
    const links = glint.copied.map((link) => new URL(link));
    assert.ok(links.every(({ pathname }) => pathname === "/photos/a.txt"));
    assert.deepEqual(
        links.map(({ searchParams }) => Number(searchParams.get("X-Amz-Expires"))),
        [86_400, 3_600, 86_400, 604_800],
    );
});

test("What a service says is wrong is said in plain words", async () => {
    const reasons: [Response, RegExp][] = [
        [refusal(403, "InvalidAccessKeyId"), /The service doesn't know this key ID/],
        [refusal(403, "SignatureDoesNotMatch"), /The secret key is wrong/],
        [refusal(403, "AccessDenied"), /This key isn't allowed to do that/],
        [refusal(404, "NoSuchBucket"), /There is no bucket with this name/],
        [refusal(403, "RequestTimeTooSkewed"), /The clock of this PC is wrong/],
        [refusal(503, "SlowDown"), /The service didn't do it: In its words/],
        [new Response("", { status: 403 }), /The server doesn't allow you to do that/],
        [new Response("<html><p>Bad gateway</html>", { status: 502 }), /The server didn't do it. Its answer was 502/],
        [new Response("<html>Hello</html>"), /This address doesn't speak S3/],
        [new Response("Hello"), /This address doesn't speak S3/],
        [
            new Response("", { status: 301, headers: { "x-amz-bucket-region": "eu-west-1" } }),
            /This bucket is in the region eu-west-1. Use the address of that one/,
        ],
        [
            new Response("", { status: 302, headers: { location: "/login" } }),
            /The server sends you on to https:\/\/s3.example.com\/login. Try that address/,
        ],
    ];
    for (const [answer, reason] of reasons) {
        const { remote } = await serviceWith(() => answer);
        await assert.rejects(listed(remote.list("photos/")), reason);
    }
});

test("When the buckets can't be listed, the page asks for the name of one", async () => {
    const closed = await serviceWith(() => refusal(403, "AccessDenied"), { bucket: "" });
    await assert.rejects(listed(closed.remote.list("")), /This key can't list the buckets. Fill in the name of yours/);
    const wrong = await serviceWith(() => refusal(403, "InvalidAccessKeyId"), { bucket: "" });
    await assert.rejects(listed(wrong.remote.list("")), /The service doesn't know this key ID/);
    const one = await serviceWith(() => new Response(NO_FILES), { bucket: "" });
    await assert.rejects(listed(one.remote.list("")), /This is the address of one bucket. Fill in its name, too/);
});

test("A copy that fails after its answer has begun removes nothing", async () => {
    const answers: [string, RegExp][] = [
        [
            "<Error><Code>InternalError</Code><Message>We are sorry</Message></Error>",
            /The service didn't do it: We are sorry/,
        ],
        // S3 can also end there without a word.
        ["", /The server didn't do it\. Its answer was 200/],
    ];
    for (const [answer, reason] of answers) {
        const server = madeS3({ "a.txt": "a" });
        const instead = ({ headers }: Request) => (headers.has("x-amz-copy-source") ? new Response(answer) : undefined);
        const page = await openPlace(await startWith(server, {}, instead));
        await page.tick(0);
        await page.press("Rename…");
        await page.fill("Name", "b.txt");
        await assert.rejects(page.press("Rename"), reason);
        assert.deepEqual(textsOf(server.files), { "a.txt": "a" });
    }
});

test("As all in a folder is copied for a new name, the page says how far that is", async () => {
    const page = await openPlace(await startWith(madeS3({ "docs/a.txt": "a", "docs/deep/b.txt": "b" })));
    await tick(page, "docs");
    await page.press("Rename…");
    await page.fill("Name", "old");
    await page.press("Rename");
    assert.deepEqual(
        page.progress.filter(({ text }) => text?.endsWith("files so far") || text?.endsWith("1 file so far")),
        [{ text: "1 file so far" }, { text: "2 files so far" }],
    );
});

test("Several parts of a large file are on their way at once, and are put together in their order", async () => {
    const server = madeS3({});
    const data = manyBytes(20_000_000);
    const second = Promise.withResolvers<void>();
    const instead = async ({ url }: Request) => {
        if (url.includes("partNumber=1&")) await second.promise;
        if (url.includes("partNumber=2&")) second.resolve();
        return undefined;
    };
    const glint = await startWith(server, { files: { "C:\\big.bin": { data } } }, instead);
    const page = await glint.run("Send to a server…", "C:\\big.bin");
    await page.open(0);
    await page.press("Send here");
    assert.deepEqual(server.files.get("big.bin"), data);
});

test("A file that is too large to be sent in parts isn't begun", async () => {
    const glint = await startGlint({ plugin, manifest, files: { "C:\\disk.img": "" } });
    const large = Object.create(glint.item("C:\\disk.img"), { size: { value: 2 ** 39 } });
    const { remote, asked } = await serviceWith(() => new Response());
    const reason = /Files of more than 313 GB can't be sent to S3/;
    await assert.rejects(
        remote.write("photos/disk.img", large, async () => {}, true),
        reason,
    );
    assert.equal(asked.length, 0);
});

test("A file that is too large for S3 to copy keeps its name", async () => {
    const server = madeS3({ "large.iso": "" });
    const list = `<ListBucketResult><Contents><Key>large.iso</Key><Size>${5 * 2 ** 30 + 1}</Size></Contents></ListBucketResult>`;
    const instead = ({ url }: Request) => (url.endsWith("prefix=") ? new Response(list) : undefined);
    const page = await openPlace(await startWith(server, {}, instead));
    await page.tick(0);
    await page.press("Rename…");
    await page.fill("Name", "small.iso");
    await assert.rejects(page.press("Rename"), /S3 gives no other name to a file of more than 5 GB/);
    assert.ok(!server.asked.some((request) => request.startsWith("DELETE")));
});

test("Nobody is asked for a path with dots, as it would lead elsewhere", async () => {
    const { remote, asked } = await serviceWith(() => new Response());
    const file = { name: "..", path: "photos/../secret", isFolder: false };
    await assert.rejects(Array.fromAsync(remote.read(file)), /a part of its path is nothing but dots/);
    assert.equal(asked.length, 0);
});

test("A browser is told what kind of file it opens", async () => {
    const heard: Record<string, string | null> = {};
    const instead = ({ method, url, headers }: Request) => {
        if (method === "PUT") heard[new URL(url).pathname] = headers.get("content-type");
        return undefined;
    };
    const files = { "C:\\a.jpg": "", "C:\\b.PDF": "", "C:\\c": "", "C:\\d.xyz": "" };
    const page = await (
        await startWith(madeS3({}), { files }, instead)
    ).run("Send to a server…", ...Object.keys(files));
    await page.open(0);
    await page.press("Send here");
    assert.deepEqual(heard, {
        "/photos/a.jpg": "image/jpeg",
        "/photos/b.PDF": "application/pdf",
        "/photos/c": "application/octet-stream",
        "/photos/d.xyz": "application/octet-stream",
    });
});
