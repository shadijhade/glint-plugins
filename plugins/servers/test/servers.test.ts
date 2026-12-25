// Tests the list of servers, and the page on which one is added or changed.

import assert from "node:assert/strict";
import { test } from "node:test";
import { startGlint, type Glint, type Page } from "glint/test";
import manifest from "../plugin.json" with { type: "json" };
import plugin from "../main.ts";
import { connections } from "../connect.ts";
import { madeDav } from "./made-dav.ts";
import { madeS3 } from "./made-s3.ts";
import { names, startWith, tick, type Made } from "./made.ts";

const ADDRESS = "https://cloud.example.com/files/";

/** The plugin without any server yet. The one that is made up answers at its address. */
const start = (made: Made, options: Partial<Parameters<typeof startGlint>[0]> = {}) =>
    startGlint({ plugin, manifest, network: made.network, ...options });

async function addDav(glint: Glint, fields: Record<string, string> = {}): Promise<Page> {
    const page = await glint.place("Servers");
    await page.press("Add a server…");
    await page.fill("Kind", "WebDAV");
    const all = { Address: ADDRESS, User: "me", Password: "pä:ss", ...fields };
    for (const [label, value] of Object.entries(all)) await page.fill(label, value);
    return page;
}

test("Without a server, the page says what to do", async () => {
    const glint = await start(madeDav({}));
    const page = await glint.place("Servers");
    assert.deepEqual(page.texts, ["There is no server yet. Add one with SFTP, WebDAV or S3 to see its files here."]);
    assert.ok(page.buttons.includes("Add a server…"));
});

test("A server is tried at once, and then kept, with its password among the secrets", async () => {
    const glint = await start(madeDav({ "a.txt": "a" }));
    const page = await addDav(glint, { "Name in the list": " My files " });
    await page.press("Add");
    assert.equal(page.title, "My files");
    assert.deepEqual(names(page), ["a.txt"]);
    const [{ id, ...server }] = glint.stored.get("servers") as { id: string }[];
    assert.deepEqual(server, { name: "My files", access: { kind: "webdav", address: ADDRESS, user: "me" } });
    assert.deepEqual([...glint.secrets], [[`server ${id}`, "pä:ss"]]);
    assert.deepEqual(glint.servers, ["https://cloud.example.com"]);
    assert.ok(!JSON.stringify([...glint.stored]).includes("pä:ss"));
    await page.press("All servers");
    assert.deepEqual(page.rows, [["My files", "WebDAV", ADDRESS]]);
});

test("Without a name of its own, a server is called as its address is", async () => {
    const glint = await start(madeDav({}));
    const page = await addDav(glint, { Address: "cloud.example.com/files" });
    await page.press("Add");
    await page.press("All servers");
    assert.deepEqual(page.rows, [["cloud.example.com", "WebDAV", ADDRESS]]);
});

test("What is wrong is said on the same page, and nothing is kept until it works", async () => {
    const glint = await start(madeDav({}));
    const page = await addDav(glint, { Password: "wrong" });
    await assert.rejects(page.press("Add"), /The server doesn't take this user and password/);
    assert.equal(page.title, "Add a server");
    assert.equal(glint.stored.size, 0);
    assert.equal(glint.secrets.size, 0);
    await page.fill("Password", "pä:ss");
    await page.press("Add");
    assert.equal(page.title, "cloud.example.com");
});

test("A server that can't be reached just now can be kept all the same", async () => {
    const network = () => Promise.reject(new Error("Nobody answers at cloud.example.com"));
    const glint = await start({ ...madeDav({}), network });
    const page = await addDav(glint);
    assert.ok(!page.buttons.includes("Keep it anyway"));
    await assert.rejects(page.press("Add"), /Nobody answers at cloud.example.com/);
    await page.press("Keep it anyway");
    assert.equal(page.title, "Servers");
    assert.deepEqual(names(page), ["cloud.example.com"]);
    assert.deepEqual([...glint.secrets.values()], ["pä:ss"]);
});

test("No server is asked for anything before the person has let the plugin reach it", async () => {
    const made = madeDav({});
    const glint = await start(made, { agrees: () => false });
    const page = await addDav(glint);
    await assert.rejects(page.press("Add"), /You didn't let the plugin reach cloud.example.com/);
    assert.deepEqual(made.asked, []);
});

test("What doesn't belong to the kind of a server isn't asked for", async () => {
    const page = await (await start(madeDav({}))).place("Servers");
    await page.press("Add a server…");
    assert.deepEqual(Object.keys(page.fields), ["Kind", "host", "user", "port", "keyFile", "folder", "name"]);
    await page.fill("Kind", "WebDAV");
    assert.deepEqual(Object.keys(page.fields), ["Kind", "address", "user", "secret", "name"]);
    await page.fill("Kind", "S3");
    assert.deepEqual(Object.keys(page.fields), ["Kind", "address", "keyId", "secret", "bucket", "region", "name"]);
});

test("What was typed is still there when somebody has tried another kind", async () => {
    const page = await addDav(await start(madeDav({})));
    await page.fill("Kind", "S3");
    await page.fill("Kind", "WebDAV");
    assert.deepEqual([page.fields.address, page.fields.user, page.fields.secret], [ADDRESS, "me", "pä:ss"]);
});

test("The page warns of an address without encryption", async () => {
    const page = await addDav(await start(madeDav({})));
    const warns = () => page.texts.some((text) => text.startsWith("With http, others"));
    assert.ok(!warns());
    await page.fill("Address", "http://nas.local/dav");
    assert.ok(warns());
});

test("A server that is changed keeps its password while no other one is typed", async () => {
    const made = madeDav({ "a.txt": "a" });
    const glint = await startWith(made);
    const page = await glint.place("Servers");
    await page.tick(0);
    await page.press("Change…");
    assert.equal(page.title, "Change “Cloud”");
    assert.equal(page.fields.secret, "");
    const { placeholder } = page.blocks.flatMap(({ form = [] }) => form).find(({ id }) => id === "secret");
    assert.equal(placeholder, "Stays as it is while this is empty");
    await page.fill("Name in the list", "Files");
    await page.press("Save");
    assert.equal(page.title, "Files");
    assert.deepEqual(names(page), ["a.txt"]);
    await page.press("All servers");
    assert.deepEqual(names(page), ["Files"]);
    assert.deepEqual([...glint.secrets], [["server dav", "pä:ss"]]);
});

test("The password of a server goes to no other one", async () => {
    const made = madeDav({ "a.txt": "a" });
    const glint = await startWith(made);
    const page = await glint.place("Servers");
    await page.tick(0);
    await page.press("Change…");
    const asked = made.asked.length;
    await page.fill("Address", "https://elsewhere.example.com/files/");
    const { placeholder } = page.blocks.flatMap(({ form = [] }) => form).find(({ id }) => id === "secret");
    assert.ok(!placeholder);
    await assert.rejects(page.press("Save"), /Fill in the password again/);
    assert.equal(made.asked.length, asked);
    assert.deepEqual([...glint.secrets], [["server dav", "pä:ss"]]);
    // Another folder of the same server is no other server.
    await page.fill("Address", ADDRESS);
    await page.press("Save");
    assert.deepEqual(names(page), ["a.txt"]);
});

test("What everybody may open needs no user and no password", async () => {
    const glint = await start(madeDav({ "a.txt": "a" }, "nothing"));
    const page = await addDav(glint, { User: "", Password: "" });
    await page.press("Add");
    assert.deepEqual(names(page), ["a.txt"]);
    assert.equal(glint.secrets.size, 0);
});

test("A server that becomes one of another kind doesn't take its old password along", async () => {
    const glint = await startWith(madeDav({}));
    const page = await glint.place("Servers");
    await page.tick(0);
    await page.press("Change…");
    await page.fill("Kind", "S3");
    await page.fill("Address", "https://cloud.example.com");
    await page.fill("Key ID", "AKID");
    await assert.rejects(page.press("Save"));
    await page.press("Keep it anyway");
    assert.deepEqual(page.rows, [["Cloud", "S3", "https://cloud.example.com"]]);
    assert.equal(glint.secrets.size, 0);
});

test("A server whose change doesn't work stays as it was", async () => {
    const glint = await startWith(madeDav({}));
    const page = await glint.place("Servers");
    await page.tick(0);
    await page.press("Change…");
    await page.fill("Password", "wrong");
    await assert.rejects(page.press("Save"), /The server doesn't take this user and password/);
    await page.press("Cancel");
    await page.press("Open");
    assert.equal(page.title, "Cloud");
    assert.deepEqual([...glint.secrets], [["server dav", "pä:ss"]]);
});

test("A server is removed with its password, and Glint reaches it no more", async () => {
    const made = madeDav({});
    const glint = await startWith(made, { stored: { servers: [made.server], "left on dav": ["half"] } });
    const page = await glint.place("Servers");
    await page.tick(0);
    await page.press("Remove…");
    assert.equal(page.title, "Remove “Cloud”?");
    await page.press("Cancel");
    assert.equal(page.rows.length, 1);
    await page.press("Remove…");
    await page.press("Remove");
    assert.equal(page.rows.length, 0);
    assert.deepEqual(glint.stored.get("servers"), []);
    assert.ok(!glint.stored.has("left on dav"));
    assert.equal(glint.secrets.size, 0);
    assert.deepEqual(glint.servers, []);
});

test("A button means the server that was picked right before it was pressed", async () => {
    const made = madeDav({ "a.txt": "a" });
    const another = { ...made.server, id: "another", name: "Another" };
    const secrets = { "server dav": made.secret, "server another": made.secret };
    const page = await (
        await startWith(made, { stored: { servers: [made.server, another] }, secrets })
    ).place("Servers");
    for (const [label, title] of [
        ["Remove…", "Remove “Another”?"],
        ["Change…", "Change “Another”"],
        ["Open", "Another"],
    ]) {
        await tick(page, "Cloud");
        const picking = tick(page, "Another");
        // Glint does that when a button is pressed meanwhile.
        page.stop();
        await page.press(label);
        await picking;
        assert.equal(page.title, title);
        if (label !== "Open") await page.press("Cancel");
    }
});

test("The menu of a server is for that one, whichever is picked", async () => {
    const made = madeDav({ "a.txt": "a" });
    const another = { ...made.server, id: "another", name: "Another" };
    const secrets = { "server dav": made.secret, "server another": made.secret };
    const glint = await startWith(made, { stored: { servers: [made.server, another] }, secrets });
    const page = await glint.place("Servers");
    const number = names(page).indexOf("Another");
    await tick(page, "Cloud");
    assert.deepEqual(page.menu(number), ["Open", "Change…", "Remove…"]);
    for (const [label, title] of [
        ["Remove…", "Remove “Another”?"],
        ["Change…", "Change “Another”"],
        ["Open", "Another"],
    ]) {
        await page.choose(label, number);
        assert.equal(page.title, title);
        if (label !== "Open") await page.press("Cancel");
    }
});

test("Glint still reaches an address that another server of the list has", async () => {
    const made = madeDav({});
    const another = { ...made.server, id: "another", name: "Another" };
    const glint = await startWith(made, { stored: { servers: [made.server, another] } });
    const page = await glint.place("Servers");
    await tick(page, "Another");
    await page.press("Remove…");
    await page.press("Remove");
    assert.deepEqual(names(page), ["Cloud"]);
    assert.deepEqual(glint.servers, ["https://cloud.example.com"]);
});

test("Only the two servers that were used last stay connected, as Glint runs few programs at once", async () => {
    const made = madeDav({});
    const ids = ["a", "b", "c"];
    await startWith(made, { secrets: Object.fromEntries(ids.map((id) => [`server ${id}`, made.secret])) });
    const { to } = connections(async (work) => void (await work()));
    const { signal } = new AbortController();
    const visits: [string, number][] = [];
    for (const id of ["a", "b", "a", "c", "a", "b"]) {
        const before = made.asked.length;
        await Array.fromAsync((await to({ ...made.server, id }, signal)).list("/files/"));
        visits.push([id, made.asked.length - before]);
    }
    // At first, a server has to say how it wants the person to sign in, so it is asked twice.
    assert.deepEqual(visits, [
        ["a", 2],
        ["b", 2],
        ["a", 1],
        ["c", 2],
        ["a", 1],
        ["b", 2],
    ]);
});

test("An S3 service opens at its buckets, or at the one that is filled in", async () => {
    const made = madeS3({ "a.txt": "a" });
    const glint = await start(made);
    const page = await glint.place("Servers");
    await page.press("Add a server…");
    await page.fill("Kind", "S3");
    const all = { Address: "s3.example.com", "Key ID": "AKID", "Secret key": "secret/+key" };
    for (const [label, value] of Object.entries(all)) await page.fill(label, value);
    await page.press("Add");
    assert.deepEqual([page.title, ...names(page)], ["s3.example.com", "photos"]);
    await page.press("All servers");
    await page.tick(0);
    await page.press("Change…");
    await page.fill("Bucket", "photos");
    await page.press("Save");
    assert.deepEqual([page.title, ...names(page)], ["s3.example.com", "a.txt"]);
});

test("The servers of the SSH settings are in the list, each once and no patterns", async () => {
    const config =
        "Host nas  NAS2 # at home\r\n  HostName 192.168.1.2\r\nHost *\r\n\r\nhost=web\nHost !old *.example.com nas\n";
    const glint = await start(madeDav({}), { files: { "C:\\Users\\You\\.ssh\\config": config } });
    const page = await glint.place("Servers");
    assert.deepEqual(page.rows, [
        ["nas", "SFTP", "nas"],
        ["NAS2", "SFTP", "NAS2"],
        ["web", "SFTP", "web"],
    ]);
    await page.tick(0);
    await assert.rejects(page.press("Remove…"), /can't be pressed now/);
    assert.deepEqual(page.menu(0), ["Open", "Change…"]);
    await page.press("Change…");
    assert.equal(page.fields.host, "nas");
});

test("The person's own servers are there though the SSH settings can't be read", async () => {
    // Many have those among other settings of theirs, and only a link to them at their place.
    for (const about of [{ fails: "Access is denied" }, { isLink: true }]) {
        const files = { "C:\\Users\\You\\.ssh\\config": { data: "Host nas", ...about } };
        const page = await (await startWith(madeDav({}), { files })).place("Servers");
        assert.deepEqual(names(page), ["Cloud"]);
    }
});
