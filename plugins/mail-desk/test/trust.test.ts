import assert from "node:assert/strict";
import { test } from "node:test";
import { bytesOf } from "../bytes/bytes.ts";
import { checkIn, inWords } from "../mail/check.ts";
import { doubtsAbout } from "../mail/doubts.ts";
import { headIn } from "../mail/head.ts";
import { messageIn } from "../mail/open.ts";
import { textOf } from "../mail/text.ts";
import { desk, file, lines, mail, part, several } from "./making.ts";

/** What the last server says of a message from example.com, whose head has these results. */
function saysOf(...results: readonly string[]): string | undefined {
    const { head } = headIn(bytesOf(lines(...results.map((one) => `Authentication-Results: ${one}`), "", "")));
    const check = checkIn(head, "example.com");
    return check && inWords(check);
}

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

test("one server can say it in several fields", async () => {
    await desk();
    const results = ["mx.a.b; dkim=pass header.d=other.org", "mx.a.b; spf=pass smtp.mailfrom=example.com"];
    assert.equal(saysOf(...results), "mx.a.b confirmed that it comes from example.com");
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
