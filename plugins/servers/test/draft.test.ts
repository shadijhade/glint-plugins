// Tests how a server is understood from what the person fills in.

import assert from "node:assert/strict";
import { test } from "node:test";
import { draftOf, namesBucket, serverOf, type Draft } from "../pages/draft.ts";

const made = (fields: Partial<Draft>) => serverOf({ ...draftOf(), ...fields }, "id");
const accessOf = (fields: Partial<Draft>) => made(fields).access;

const SFTP = { kind: "sftp", host: "example.com", port: null, user: "", keyFile: "", folder: "" };

test("A server for SFTP can be filled in as people know it", () => {
    assert.deepEqual(accessOf({ host: " example.com " }), SFTP);
    assert.deepEqual(accessOf({ host: "me@example.com" }), { ...SFTP, user: "me" });
    assert.deepEqual(accessOf({ host: "me@example.com:2222" }), { ...SFTP, user: "me", port: 2222 });
    assert.deepEqual(accessOf({ host: "sftp://j%C3%B6rg@example.com:2222/srv/my%20data/" }), {
        ...SFTP,
        user: "jörg",
        port: 2222,
        folder: "/srv/my data",
    });
    assert.deepEqual(accessOf({ host: "ssh://example.com" }), SFTP);
    assert.deepEqual(accessOf({ host: "web_01" }), { ...SFTP, host: "web_01" });
    assert.deepEqual(
        accessOf({ host: "example.com", user: " me ", port: 22, folder: " /srv ", keyFile: '"C:\\my keys\\id"' }),
        {
            ...SFTP,
            user: "me",
            port: 22,
            folder: "/srv",
            keyFile: "C:\\my keys\\id",
        },
    );
});

test("A % that stands for itself in an address is taken as it was typed", () => {
    assert.deepEqual(accessOf({ host: "me%nas@example.com" }), { ...SFTP, user: "me%nas" });
    assert.deepEqual(accessOf({ host: "sftp://example.com/100% my%20own" }), { ...SFTP, folder: "/100% my own" });
    assert.equal(made({ kind: "s3", address: "s3.example.com/100%" }).name, "100%");
});

test("What is filled in below counts where the address says nothing of it", () => {
    const server = { host: "sftp://example.com/from/address", user: "me", port: 2222, folder: "/from/below" };
    assert.deepEqual(accessOf(server), { ...SFTP, user: "me", port: 2222, folder: "/from/below" });
});

test("What can't be a server for SFTP is named", () => {
    assert.throws(() => made({ host: "  " }), /Fill in the server's name or address/);
    assert.throws(() => made({ host: "-oProxyCommand=calc" }), /“-oProxyCommand=calc” isn't the name of a server/);
    assert.throws(() => made({ host: "me@-oProxyCommand=calc" }), /isn't the name of a server/);
    assert.throws(() => made({ host: "my server" }), /“my server” isn't the name of a server/);
    assert.throws(() => made({ host: "me@" }), /“me@” isn't the name of a server/);
});

test("A WebDAV address is one of a folder, and has https when nobody says otherwise", () => {
    const addresses = {
        "cloud.example.com/dav": "https://cloud.example.com/dav/",
        " https://cloud.example.com/my files// ": "https://cloud.example.com/my%20files/",
        "davs://cloud.example.com:8443": "https://cloud.example.com:8443/",
        "webdavs://cloud.example.com": "https://cloud.example.com/",
        "dav://nas.local/dav": "http://nas.local/dav/",
        "http://nas.local/dav/?a=b#c": "http://nas.local/dav/",
    };
    for (const [typed, address] of Object.entries(addresses)) {
        assert.deepEqual(accessOf({ kind: "webdav", address: typed, user: " me " }), {
            kind: "webdav",
            address,
            user: "me",
        });
    }
});

test("What can't be the address of a server is named, and a password in it isn't kept", () => {
    assert.throws(() => made({ kind: "webdav" }), /Fill in the address of the server/);
    assert.throws(
        () => made({ kind: "webdav", address: "ftp://a.com" }),
        /“ftp:\/\/a.com” isn't the address of a server/,
    );
    assert.throws(() => made({ kind: "s3", address: "https://" }), /isn't the address of a server/);
    for (const address of ["https://me:secret@cloud.example.com", "https://me@cloud.example.com"]) {
        const reason = /Fill in the user and the password below, not in the address/;
        assert.throws(() => made({ kind: "webdav", address }), reason);
    }
});

test("A bucket is found in the address, where the services show it", () => {
    const bucketIn = (address: string, more: Partial<Draft> = {}) => {
        const access = accessOf({ kind: "s3", address, ...more });
        return access.kind === "s3" && [access.address, access.bucket, access.isOneBucket];
    };
    const amazon = "https://s3.eu-central-1.amazonaws.com";
    assert.deepEqual(bucketIn(amazon), [amazon, "", false]);
    assert.deepEqual(bucketIn(amazon, { bucket: " photos " }), [amazon, "photos", false]);
    const own = "https://my.photos.s3.eu-central-1.amazonaws.com";
    assert.deepEqual(bucketIn(own), [own, "my.photos", true]);
    const cloudflare = "https://0a1b.r2.cloudflarestorage.com";
    assert.deepEqual(bucketIn(`${cloudflare}/photos`), [cloudflare, "photos", false]);
    // A server that has the name of a bucket needn't be that of the bucket alone.
    const nas = "https://photos.example.com";
    assert.deepEqual(bucketIn(nas, { bucket: "photos" }), [nas, "photos", true]);
    assert.deepEqual(bucketIn(nas, { bucket: "photos", isOneBucket: false }), [nas, "photos", false]);
    assert.ok(namesBucket({ ...draftOf(), address: "photos.example.com", bucket: "photos" }));
    assert.ok(!namesBucket({ ...draftOf(), address: "photos.example.com", bucket: "" }));
    assert.ok(!namesBucket({ ...draftOf(), address: "https://", bucket: "photos" }));
});

test("A server without a name is called by its host or its bucket", () => {
    assert.equal(made({ host: "me@example.com" }).name, "example.com");
    assert.equal(made({ kind: "webdav", address: "https://cloud.example.com/dav" }).name, "cloud.example.com");
    assert.equal(made({ kind: "s3", address: "s3.example.com", bucket: "photos" }).name, "photos");
    assert.equal(made({ kind: "s3", address: "s3.example.com" }).name, "s3.example.com");
    assert.equal(made({ host: "example.com", name: " Mine " }).name, "Mine");
});

test("A server that is changed is on the page as it was filled in", () => {
    const server = made({ kind: "s3", address: "s3.example.com", bucket: "photos", keyId: "AKID", region: "mars-1" });
    assert.deepEqual(serverOf(draftOf(server), "id"), server);
    assert.equal(draftOf(server).secret, "");
});
