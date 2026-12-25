import assert from "node:assert/strict";
import { test } from "node:test";
import { bytesOf } from "../bytes/bytes.ts";
import { checkIn, inWords } from "../mail/check.ts";
import { doubtsAbout } from "../mail/doubts.ts";
import { headIn } from "../mail/head.ts";
import { messageIn } from "../mail/open.ts";
import { textOf } from "../mail/text.ts";
import { desk, file, isQuick, lines, mail, part, several } from "./making.ts";

/** What the last server says of a message from example.com, whose head has these fields. */
function saysIn(...fields: readonly string[]): string | undefined {
    const { head } = headIn(bytesOf(lines(...fields, "", "")));
    const check = checkIn(head, "example.com");
    return check && inWords(check);
}

/** What it says of one whose head has these results. */
const saysOf = (...results: readonly string[]): string | undefined =>
    saysIn(...results.map((one) => `Authentication-Results: ${one}`));

/** What a server writes of a message that comes from example.com. Anybody else can write it too. */
const PASSED = "dmarc=pass header.from=example.com";

/** One of the servers at which mail for people with Yahoo or AOL arrives. */
const YAHOO = "atlas116.free.mail.bf1.yahoo.com";

/** Where a message is from that somebody else than example.com sends, as the server sees it that receives it. */
const SEEN = "(evil.example.org [1.2.3.4])";

/** What somebody should know about a message. */
async function doubtsIn(text: string): Promise<string[]> {
    await desk();
    const message = await messageIn(bytesOf(text));
    return doubtsAbout(message, textOf(message).blocks, checkIn(message.head, "example.com"));
}

test("the results of the last server are told in plain words", async () => {
    await desk();
    const passed = "mx.a.b confirmed that it comes from example.com";
    const failed = "mx.a.b could not confirm that it comes from example.com";
    assert.equal(saysOf("mx.a.b; spf=pass smtp.mailfrom=x.y; dkim=pass; dmarc=pass header.from=example.com"), passed);
    assert.equal(saysOf("mx.a.b 1; dkim=pass (2048-bit; ok) header.d=mail.example.com"), passed);
    assert.equal(saysOf("mx.a.b; spf=pass smtp.mailfrom=anna@example.com"), passed);
    assert.equal(saysOf("mx.a.b; dkim=pass header.i=@example.com; dmarc=fail header.from=example.com"), failed);
    assert.equal(saysOf("mx.a.b; spf=softfail smtp.mailfrom=anna@example.com"), failed);
    assert.equal(
        saysOf("spf=fail (sender IP is 1.2.3.4) smtp.mailfrom=example.com; dkim=none; dmarc=none"),
        "The server that received it could not confirm that it comes from example.com",
    );
});

test("nothing is said where nobody knows, or where the sender could have written it", async () => {
    await desk();
    assert.equal(saysOf(), undefined);
    assert.equal(saysOf("mx.a.b; none"), undefined);
    assert.equal(saysOf("mx.a.b; dkim=pass header.d=newsletter.org; spf=neutral smtp.mailfrom=example.com"), undefined);
    assert.equal(saysOf("mx.a.b; none", "forged.example.com; dmarc=pass header.from=example.com"), undefined);
});

test("no sender can confirm their own message", async () => {
    await desk();
    const forged = `Authentication-Results: mx.a.b; ${PASSED}`;
    const forgedOfGoogle = `Authentication-Results: mx.google.com; ${PASSED}`;
    const forgedOfMicrosoft = `Authentication-Results: ${PASSED}`;
    const forgedOfYahoo = `Authentication-Results: ${YAHOO}; ${PASSED}`;
    const heads: readonly (readonly string[])[] = [
        // The server that received it says nothing of where it comes from.
        [`Received: from evil.example.org ${SEEN} by mx.a.b (Postfix) with ESMTPS id 1`, forged],
        [
            "Received: from mx.a.b by mx.a.b with LMTP id 2",
            `Received: from x ${SEEN} by mx.a.b with ESMTP id 1`,
            forged,
        ],
        // Behind some routers, all that comes from outside has an address of the house. On the same machine there can
        // be a website that somebody broke into.
        [
            "Received: from evil.example.org (10.0.0.254) by mx.a.b (10.0.0.5) with Microsoft SMTP Server id 15.1",
            forged,
        ],
        ["Received: from localhost (localhost [127.0.0.1]) by mx.a.b (Postfix) with ESMTP id 1", forged],
        // Whoever sends a message chooses a name and an address, and those can look like the rest of the line.
        [`Received: from x by mx.a.b with LMTP ${SEEN} by mx.a.b (Postfix) with ESMTP id 1`, forged],
        [
            `Received: from x ${SEEN} by mx.a.b with esmtp (Exim) (envelope-from <"x by y with LMTP"@example.org>)`,
            forged,
        ],
        [`Received: from x by mx.google.com with ESMTP ${SEEN} by mx.a.b with ESMTP id 1`, forgedOfGoogle],
        [`Received: from x by a.prod.outlook.com with ESMTP ${SEEN} by mx.a.b with ESMTP id 1`, forgedOfMicrosoft],
        [`Received: from 10.1.2.3 by ${YAHOO} with HTTPS ${SEEN} by mx.a.b with ESMTP id 1`, forgedOfYahoo],
        [
            "Received: from 10.1.2.3 by mx.a.b with ESMTP id 1",
            `Received: from 10.1.2.3 by ${YAHOO} with HTTPS`,
            forgedOfYahoo,
        ],
        // Google isn't the only one whose servers have an address for a name.
        ["Received: from 1.2.3.4 (EHLO evil.example.org) by 10.1.2.3 with SMTPs", forgedOfGoogle],
        // What comes below the results of the server has its name as well, or none, as Microsoft's.
        [
            "Received: by 2002:a05:6a10:1:b0:1:2:3 with SMTP id 2",
            `Received: from evil.example.org ${SEEN} by mx.google.com with ESMTPS id 1`,
            "Authentication-Results: mx.google.com; spf=none smtp.mailfrom=example.org",
            forgedOfGoogle,
        ],
        [`Received: from 10.1.2.3 by ${YAHOO} with HTTPS`, `Authentication-Results: ${YAHOO}; spf=none`, forgedOfYahoo],
        ["Authentication-Results: spf=none; dkim=none; dmarc=none", forgedOfMicrosoft],
    ];
    for (const head of heads) assert.equal(saysIn(...head), undefined, head.join("\n"));

    const failed = "The server that received it could not confirm that it comes from example.com";
    assert.equal(saysOf("spf=fail (sender IP is 1.2.3.4) smtp.mailfrom=example.com; dmarc=none", PASSED), failed);
});

test("what a sender can choose of their address isn't taken for a result", async () => {
    await desk();
    const results = [
        "dmarc=pass header.from=example.org",
        'spf=pass smtp.mailfrom="example.com"@example.org',
        `spf=pass smtp.mailfrom="x; ${PASSED}"@example.org`,
        `spf=pass (domain of "x); ${PASSED}; ("@example.org) smtp.mailfrom=example.org`,
        "spf=pass smtp.mailfrom=https://example.com/x@example.org",
        "spf=pass smtp.helo=header.d=example.com smtp.mailfrom=example.org",
        'spf=pass smtp.helo="x header.d=example.com" smtp.mailfrom=example.org',
    ];
    for (const one of results) assert.equal(saysOf(`mx.a.b; ${one}`), undefined, one);
    assert.equal(
        saysOf('mx.a.b; spf=pass smtp.mailfrom="anna=example.org"@example.com'),
        "mx.a.b confirmed that it comes from example.com",
    );
    assert.equal(
        saysOf('mx.a.b; spf=pass smtp.mailfrom="anna=example.org@example.com"'),
        "mx.a.b confirmed that it comes from example.com",
    );
});

test("quotes and brackets in the name of somebody's own server or key confirm nothing", async () => {
    await desk();
    const line = `Received: from evil.example.org ${SEEN} by mx.a.b (Exim 4.97) with esmtps id 1`;
    const says = (results: string) => saysIn(`Authentication-Results: mx.a.b; ${results}`, line);
    const failed = "mx.a.b could not confirm that it comes from example.com";
    const forged = [
        'dkim=pass (2048-bit key) header.d=example.com".evil.example.org header.b=x',
        'dkim=pass (2048-bit key) header.d=x".evil.example.org header.s=a".example.com header.b=x',
        'dkim=pass header.d=evil.example.org header.s=x"y header.b=x',
        "dkim=pass header.d=example.com(.evil.example.org",
        "dkim=pass header.d=example.com\\.evil.example.org",
        "spf=pass (domain of x(y.example.org) smtp.mailfrom=example.com",
        'dkim=pass header.s=x" header.b=x; spf=pass smtp.mailfrom="; spf=pass smtp.mailfrom=example.com; "@example.org',
    ];
    for (const results of forged) {
        assert.equal(says(results), undefined, results);
        assert.equal(says(`${results}; dmarc=none header.from=example.com`), undefined, results);
        assert.equal(says(`${results}; dmarc=fail header.from=example.com`), failed, results);
    }
    // Servers write these signs too.
    const real = [
        "dkim=pass header.i=@example.com header.s=key header.b=x; dmarc=pass (p=NONE dis=NONE) header.from=example.com",
        "dkim=pass header.i=@example.com header.s=key; dmarc=pass(p=REJECT) header.from=example.com",
        'dkim=pass (2048-bit key; unprotected) header.d=example.com header.i=@example.com header.b="AbC1/+="',
        'dkim=pass reason="2048-bit key; insecure key" header.d=example.com header.b=x',
    ];
    for (const results of real) {
        assert.equal(says(results), "mx.a.b confirmed that it comes from example.com", results);
    }
});

test("nothing is said where a server writes a no above its line, and a yes stands below it", async () => {
    await desk();
    const says = (above: string, ...below: readonly string[]) =>
        saysIn(
            `Authentication-Results: mx.a.b; ${above}`,
            "Received: from mail.example.org (mail.example.org [5.6.7.8]) by mx.a.b (Postfix) with ESMTPS id 1",
            ...below.map((results) => `Authentication-Results: mx.a.b; ${results}`),
        );
    // Somebody had it sent on to another address. Then it doesn't come from the server that the address stands for.
    const softfail = "spf=softfail smtp.mailfrom=anna@example.com";
    assert.equal(says(softfail, PASSED, "dkim=pass header.d=example.com"), undefined);
    const failed = "mx.a.b could not confirm that it comes from example.com";
    assert.equal(says(softfail), failed);
    assert.equal(says("dmarc=fail header.from=example.com", PASSED), failed);
});

test("the servers that received a message are believed, wherever they write what they found out", async () => {
    await desk();
    const from = "mail.example.com (mail.example.com [5.6.7.8])";
    const passed = "mx.a.b confirmed that it comes from example.com";
    const above = [
        `Authentication-Results: mx.a.b; ${PASSED}`,
        `Received: from ${from} by mx.a.b (Postfix) with ESMTPS id 1`,
    ];
    assert.equal(saysIn(...above), passed);
    assert.equal(
        saysIn(
            "Received: from mx.a.b ([unix socket]) by mx.a.b (Cyrus 3.4.1) with LMTPA",
            "Received: from mx.a.b (LHLO mx.a.b) (10.0.0.1) by mx.a.b with LMTP",
            "Authentication-Results: mx.a.b (amavisd-new); dkim=pass (2048-bit key) header.d=example.com",
            `Received: from ${from} by mx.a.b (Postfix) with ESMTPS id 1`,
        ),
        passed,
    );

    // Google writes it below its own line, and so does Yahoo.
    const google = [
        `Received: from ${from} by mx.google.com with ESMTPS id 1`,
        `Authentication-Results: mx.google.com; ${PASSED}`,
    ];
    for (const line of [
        "Received: by 2002:a05:6a10:1:b0:1:2:3 with SMTP id 2",
        "Received: by 10.36.81.3 with SMTP id 2",
    ]) {
        assert.equal(saysIn(line, ...google), "mx.google.com confirmed that it comes from example.com");
    }
    for (const inner of ["10.197.34.204", "127.0.0.1"]) {
        assert.equal(
            saysIn(
                `Received: from ${inner} by ${YAHOO} pod-id NONE with HTTPS`,
                "X-Originating-Ip: [5.6.7.8]",
                `Authentication-Results: ${YAHOO}; ${PASSED}`,
                "Received: from 5.6.7.8 (EHLO mail.example.com) by 10.197.34.204 with SMTPs",
            ),
            `${YAHOO} confirmed that it comes from example.com`,
        );
    }
    // Microsoft writes it above its line, but Outlook can have all of these lines together.
    const inner =
        "Received: from A.EURP01.PROD.OUTLOOK.COM (2603:10a6::1) by B.eurprd01.prod.exchangelabs.com with HTTPS";
    const outer = "Received: from mail.example.com (5.6.7.8) by C.mail.protection.outlook.com (10.1.2.3) with ESMTP";
    const microsoft = `Authentication-Results: spf=pass (sender IP is 5.6.7.8) smtp.mailfrom=example.com; ${PASSED}`;
    const known = "The server that received it confirmed that it comes from example.com";
    assert.equal(saysIn(inner, microsoft, outer), known);
    assert.equal(
        saysIn(inner, outer, "Received: from pc by mail.example.com (Postfix) with ESMTPA id 1", microsoft),
        known,
    );
});

test("one server can say it in several fields", async () => {
    await desk();
    const results = ["mx.a.b; dkim=pass header.d=other.org", "mx.a.b; spf=pass smtp.mailfrom=example.com"];
    assert.equal(saysOf(...results), "mx.a.b confirmed that it comes from example.com");
});

test("a head that is made to take long is read as fast as any other", async () => {
    await desk();
    for (const piece of ["a", '"', '\\"', "(", " header.d=", ' header.d="', "spf=pass;"]) {
        await isQuick(piece, () => saysOf(`mx.a.b; spf=pass smtp.mailfrom="${piece.repeat(1_000_000 / piece.length)}`));
    }
    for (const piece of ["a", " ", " by x", "(a) ", "((", "a.outlook.com"]) {
        const line = `Received: from x by mx.a.b ${piece.repeat(1_000_000 / piece.length)}`;
        await isQuick(piece, () => saysIn(line, `Authentication-Results: ${PASSED}`));
    }
});

test("a message that looks like something else is told apart from others", async () => {
    const html = part("text/html", '<a href="https://evil.example.org/x">https://www.example.com</a>');
    const suspicious = mail(
        {
            From: '"service@bank.com" <x@example.com>',
            "Reply-To": "<y@example.net>",
            "Authentication-Results": "mx.a.b; dmarc=fail",
        },
        several("mixed", html, file("Offer.pdf.exe", "MZ")),
    );
    assert.deepEqual(await doubtsIn(suspicious), [
        "The sender's name is “service@bank.com”, but the address is x@example.com",
        "mx.a.b could not confirm that it comes from example.com",
        "Answers go to y@example.net, not to the sender",
        "The link “www.example.com” leads to evil.example.org",
        "“Offer.pdf.exe” is a program. Open it only if you know what it does",
    ]);
});

test("a message as people send it raises no doubts", async () => {
    const html = part(
        "text/html",
        '<a href="https://www.example.com/x">example.com</a> <a href="https://a.b">here</a>',
    );
    const parts = several("mixed", html, file("Offer.pdf", "%PDF"));
    assert.deepEqual(await doubtsIn(mail({}, parts)), []);
    assert.deepEqual(await doubtsIn(mail({ From: '"Anna@Example.com" <anna@example.com>' }, parts)), []);
    assert.deepEqual(await doubtsIn(mail({ "Reply-To": "Office <office@mail.example.com>" }, parts)), []);
    const list = { "Reply-To": "roofs@lists.example.org", "List-Id": "<roofs.lists.example.org>" };
    assert.deepEqual(await doubtsIn(mail(list, parts)), []);
});

test("senders and servers within a company have no dots in their names", async () => {
    const local = mail({ From: "root@localhost", "Reply-To": "admin@server" });
    assert.deepEqual(await doubtsIn(local), ["Answers go to admin@server, not to the sender"]);
    assert.deepEqual(await doubtsIn(mail({ From: "root@localhost", "Reply-To": "admin@localhost" })), []);
    assert.deepEqual(await doubtsIn(mail({ From: "Mailer", "Reply-To": "admin@server" })), []);
});

test("there are never more than three warnings of one kind", async () => {
    const programs = Array.from({ length: 9 }, (_, at) => file(`${at}.exe`, "MZ"));
    assert.equal((await doubtsIn(mail({}, several("mixed", ...programs)))).length, 3);
});
