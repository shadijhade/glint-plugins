// Tests how `ssh` is started and understood, and that nobody goes on before the person has agreed to a server's key.

import assert from "node:assert/strict";
import { test } from "node:test";
import { plugin as pluginOf, ui } from "glint";
import { startGlint } from "glint/test";
import manifest from "../plugin.json" with { type: "json" };
import plugin from "../main.ts";
import type { Connections } from "../connect.ts";
import { browse } from "../pages/browse.ts";
import { deskFor } from "../pages/desk.ts";
import { serverList } from "../pages/list.ts";
import { trust } from "../pages/trust.ts";
import type { Sftp } from "../server.ts";
import { filesOf } from "../sftp/files.ts";
import { agreeTo, agreedKeyOf } from "../sftp/host-keys.ts";
import { sessionWith } from "../sftp/session.ts";
import { hostsInSettings } from "../sftp/settings.ts";
import { UnknownKey, argumentsFor, failureOf, isHost } from "../sftp/ssh.ts";
import { madeSftp, type MadeSftp } from "./made-sftp.ts";
import { names, open, tick } from "./made.ts";

const SERVER: Sftp = { kind: "sftp", host: "example.com", port: null, user: "", keyFile: "", folder: "" };

const KEY = "SHA256:+DiY3wvvV6TuJJhbpZisF/zLDA0zPMSvHdkr4UvCOqU";
const OTHER_KEY = "SHA256:p2QAMXNIC1TJYWeIOttrVc98/R1BUFWu3/LiyKgUfQM";

/** Glint with an `ssh` that writes this when it is asked to tell all it does. */
const startWith = (errors = "") =>
    startGlint({
        plugin,
        manifest,
        programs: { ssh: ([first]) => (first === "-v" ? { errors, code: 255 } : { code: 255 }) },
    });

test("ssh gets what the person has filled in, and its own settings count for all else", () => {
    const whole = argumentsFor({ ...SERVER, port: 2222, user: "me", keyFile: "C:\\my keys\\id" });
    const after = whole.slice(whole.lastIndexOf("-o") + 2);
    assert.deepEqual(after, ["-p", "2222", "-l", "me", "-i", "C:\\my keys\\id", "-s", "--", "example.com", "sftp"]);
    const plain = argumentsFor(SERVER);
    assert.deepEqual(plain.slice(plain.lastIndexOf("-o") + 2), ["-s", "--", "example.com", "sftp"]);
});

test("ssh never waits for an answer that nobody sees, and takes no key that nobody has agreed to", () => {
    const options = argumentsFor(SERVER).filter((_, at, all) => all[at - 1] === "-o");
    assert.ok(options.includes("BatchMode=yes"));
    assert.ok(options.includes("StrictHostKeyChecking=yes"));
    assert.ok(!options.some((option) => option.startsWith("KnownHostsCommand")));
    const command = `KnownHostsCommand=C:\\Windows\\System32\\cmd.exe /c if %f==${KEY} echo %H %t %K`;
    assert.ok(argumentsFor(SERVER, KEY).includes(command));
});

test("What ssh would take for an option is no server", () => {
    for (const host of ["example.com", "web_01", "10.0.0.7", "[fe80::1]", "fe80::1", "nas"])
        assert.ok(isHost(host), host);
    for (const host of ["-oProxyCommand=calc", "", "a b", "*.example.com", "a;b", "a%b", "a\nb"]) {
        assert.ok(!isHost(host), host);
    }
});

test("What ssh says is said in plain words", async () => {
    await startWith();
    const server = { ...SERVER, port: 2222, keyFile: "C:\\gone" };
    const reasons: [string, RegExp][] = [
        ["Warning: Identity file C:\\gone not accessible: No such file or directory.", /There is no key at C:\\gone/],
        ["@ WARNING: UNPROTECTED PRIVATE KEY FILE! @", /Others can read your key file/],
        ["me@example.com: Permission denied (publickey,password).", /The server takes none of your keys/],
        ["Received disconnect from 10.0.0.7 port 22:2: Too many authentication failures", /takes none of your keys/],
        ["ssh: Could not resolve hostname example.com: No such host is known. ", /no server called “example.com”/],
        ["", /The server takes no SSH there. Is the port right?/],
        ["ssh: connect to host example.com port 22: Connection refused", /takes no SSH there/],
        ["ssh: connect to host example.com port 22: Connection timed out", /The server doesn't answer/],
        ["subsystem request failed on channel 0", /The server has no SFTP/],
        [
            "command-line: line 0: Bad configuration option: knownhostscommand",
            /Run “ssh -p 2222 example.com” in a term/,
        ],
        ["First line\r\nbanner exchange: invalid format\r\n", /^ssh can't connect: banner exchange: invalid format$/],
    ];
    for (const [errors, reason] of reasons) assert.match((await failureOf(errors, server)).message, reason);
});

const VERIFICATION = "No ED25519 host key is known for example.com.\r\nHost key verification failed.\r\n";

/** What `ssh -v` writes on its way to a server whose key isn't known. */
const toldAt = (...keys: string[]) =>
    keys.map((key) => `debug1: Server host key: ssh-ed25519 ${key}\r\ndebug1: read_passphrase\r\n`).join("");

test("The key of a server that this PC sees for the first time is there to be shown", async () => {
    await startWith(toldAt(KEY));
    const error = await failureOf(VERIFICATION, SERVER);
    assert.ok(error instanceof UnknownKey);
    assert.deepEqual([error.key, error.isChanged], [KEY, false]);
});

test("Behind another server, the key that counts is that of the last one", async () => {
    await startWith(toldAt(OTHER_KEY, KEY));
    const error = await failureOf(VERIFICATION, SERVER);
    assert.ok(error instanceof UnknownKey);
    assert.equal(error.key, KEY);
});

test("Another key than the one that was agreed to, or that ssh knows, isn't taken for a first one", async () => {
    await startWith(toldAt(OTHER_KEY));
    const changed = await failureOf(`@ REMOTE HOST IDENTIFICATION HAS CHANGED! @\r\n${VERIFICATION}`, SERVER);
    assert.ok(changed instanceof UnknownKey && changed.isChanged);
    await agreeTo(SERVER, KEY);
    const another = await failureOf(VERIFICATION, SERVER);
    assert.ok(another instanceof UnknownKey && another.isChanged);
});

test("Each server has its own key, also two behind one name, and one can be forgotten", async () => {
    await startWith();
    const all = [SERVER, { ...SERVER, port: 2222 }, { ...SERVER, port: 2022 }];
    const agreed = () => Promise.all(all.map(agreedKeyOf));
    await agreeTo(all[0], KEY);
    await agreeTo(all[1], OTHER_KEY);
    assert.deepEqual(await agreed(), [KEY, OTHER_KEY, undefined]);
    await agreeTo(all[0], null);
    assert.deepEqual(await agreed(), [undefined, OTHER_KEY, undefined]);
});

test("With an ssh that can't be told a key, its own list of servers counts from then on", async () => {
    await startWith();
    await agreeTo(SERVER, KEY);
    const error = await failureOf("Bad configuration option: knownhostscommand", SERVER);
    assert.match(error.message, /Run “ssh example.com” in a terminal once and say yes to the key, then try again here/);
    assert.equal(await agreedKeyOf(SERVER), undefined);
});

test("A mistake in the person's SSH settings is named as ssh does it, and the key they agreed to stays", async () => {
    await startWith();
    await agreeTo(SERVER, KEY);
    const file = "C:\\Users\\You/.ssh/config";
    const mistake = `${file}: line 3: Bad configuration option: usekeychain`;
    const errors = `${mistake}\r\n${file}: terminating, 1 bad configuration options\r\n`;
    assert.equal((await failureOf(errors, SERVER)).message, `ssh can't connect: ${mistake}`);
    assert.equal(await agreedKeyOf(SERVER), KEY);
});

/** The page that asks for a key, alone in a place. */
async function askFor(isChanged: boolean) {
    const agreed: string[] = [];
    const alone = pluginOf({
        places: {
            servers(stay) {
                const desk = deskFor(stay);
                desk.turnTo(() => ui.page("Before"));
                const server = { id: "a", name: "web01", access: SERVER };
                desk.turnTo(trust(desk, server, new UnknownKey(KEY, isChanged), async () => void agreed.push(KEY)));
                return desk.view;
            },
        },
    });
    const glint = await startGlint({ plugin: alone, manifest });
    return { page: await glint.place("Servers"), agreed };
}

test("The person sees the key before anything else goes to the server", async () => {
    const first = await askFor(false);
    assert.equal(first.page.title, "Is it the right server?");
    assert.ok(first.page.texts.some((text) => text.includes(KEY)));
    assert.deepEqual(first.agreed, []);
    await first.page.press("It is the right one");
    assert.deepEqual([first.page.title, ...first.agreed], ["Before", KEY]);
    const changed = await askFor(true);
    assert.equal(changed.page.title, "Is it still the right server?");
    await changed.page.press("Cancel");
    assert.deepEqual([changed.page.title, ...changed.agreed], ["Before"]);
});

/** The place of the plugin with a server that shows KEY, and that is reached without `ssh`. */
async function placeWith({ carrier }: MadeSftp) {
    const session = sessionWith(carrier);
    const behind = async (work: () => Promise<unknown>) => void (await work());
    const connections: Connections = {
        async to({ access }, signal) {
            assert.ok(access.kind === "sftp");
            if ((await agreedKeyOf(access)) !== KEY) throw new UnknownKey(KEY, false);
            return filesOf(await session, { id: "sftp", folder: access.folder, signal, behind });
        },
        renew: async () => {},
        end() {},
    };
    const alone = pluginOf({
        places: {
            async servers(stay) {
                const desk = { ...deskFor(stay), connections };
                desk.turnTo(await serverList(desk, "Servers", (folder) => browse(desk, folder)));
                return desk.view;
            },
        },
    });
    const files = { "C:\\Users\\You\\.ssh\\config": "Host web01" };
    return (await startGlint({ plugin: alone, manifest, files })).place("Servers");
}

test("A server opens once the person has agreed to its key, and the pages work with SFTP too", async () => {
    const server = madeSftp({ "docs/deep/a.txt": "a", "docs/b.txt": "b", "note.txt": "a note" });
    const page = await placeWith(server);
    await page.open(0);
    assert.equal(page.title, "Is it the right server?");
    assert.deepEqual(server.asked, []);
    await page.press("It is the right one");
    assert.equal(page.title, "web01");
    assert.deepEqual(names(page), ["docs", "note.txt"]);
    assert.ok(!page.buttons.includes("Copy a link…"));
    await tick(page, "docs");
    await page.press("Delete…");
    await page.press("Delete for good");
    await page.press("New folder…");
    await page.fill("Name", "ü");
    await page.press("Make it");
    assert.deepEqual(names(page), ["ü", "note.txt"]);
    assert.deepEqual([...server.nodes.keys()].slice(3), ["/home/me/note.txt", "/home/me/\xc3\xbc"]);
    await open(page, "note.txt");
    assert.deepEqual(page.texts, ["```\na note\n```"]);
});

test("A PC without ssh is told apart from a server that doesn't answer", async () => {
    const page = await (await startGlint({ plugin, manifest })).place("Servers");
    await page.press("Add a server…");
    await page.fill("Server", "me@example.com");
    await assert.rejects(page.press("Add"), /ssh isn't on this PC/);
    assert.equal(page.title, "Add a server");
});

test("The servers in the SSH settings are found, however they are written", async () => {
    const config = [
        "# Host commented",
        "Host web01 web02",
        "\tHostName 10.0.0.7",
        "host = nas",
        "Host *.example.com !bad gate # the way in",
        "Match host other",
        "HostKeyAlias alias",
        "Host web01",
    ].join("\r\n");
    await startGlint({ plugin, manifest, files: { "C:\\Users\\You\\.ssh\\config": config } });
    assert.deepEqual(await hostsInSettings(), ["web01", "web02", "nas", "gate"]);
});
