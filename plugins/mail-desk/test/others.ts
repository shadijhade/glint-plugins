// Files that other programs wrote. All people and texts in them are made up.

import { inflate } from "glint";
import type { Bytes } from "../bytes/bytes.ts";
import { lines } from "./making.ts";

const from = (base64: string): Bytes => Uint8Array.fromBase64(base64);

/** Some are packed with Deflate, as there is not much in them for their size. */
const unpacked = (base64: string): Bytes => inflate(from(base64), { format: "raw" }).bytes;

/**
 * A message with its text in two ways, a picture in it, a file and another message. By the `email` of Python 3.13:
 *
 *     message = EmailMessage(policy.SMTP)
 *     message["From"] = Address("Jürgen Groß", addr_spec="j@example.com")
 *     message["To"] = "Ben <ben@example.org>, 日本 太郎 <taro@example.jp>"
 *     message["Subject"] = "Angebot für das Dach und noch viel mehr, was in eine Zeile nicht hineinpasst – 屋根"
 *     message["Date"] = "Wed, 23 Dec 2026 10:11:12 +0100"
 *     message.set_content("Hier ist das Angebot für das Dach. Grüße\n")
 *     message.add_alternative('<p>Hier ist <b>das Angebot</b>. <img src="cid:logo" width="120"></p>', subtype="html")
 *     message.get_payload()[1].add_related(b"\x89PNG\r\n\x1a\nlogo", "image", "png", cid="<logo>", filename="logo.png")
 *     message.add_attachment(b"%PDF-1.4 roof", maintype="application", subtype="pdf",
 *         filename="Angebot für das Dach, neu und schöner.pdf")
 *     message.add_attachment(inner)
 */
export const MAIL_BY_PYTHON = from(`
RnJvbTogPT91dGYtOD9xP0o9QzM9QkNyZ2VuX0dybz1DMz05Rj89IDxqQGV4YW1wbGUuY29tPg0KVG86IEJlbiA8YmVuQGV4YW1wbGUub3JnPiwgPT91
dGYtOD9iPzVwZWw1cHlzSU9Xa3F1bURqZz09Pz0gPHRhcm9AZXhhbXBsZS5qcD4NClN1YmplY3Q6IEFuZ2Vib3QgPT91dGYtOD9xP2Y9QzM9QkNyPz0g
ZGFzIERhY2ggdW5kIG5vY2ggdmllbCBtZWhyLCB3YXMgaW4gZWluZQ0KIFplaWxlIG5pY2h0IGhpbmVpbnBhc3N0ID0/dXRmLTg/Yj80b0NUSU9XeGkr
YWd1UT09Pz0NCkRhdGU6IFdlZCwgMjMgRGVjIDIwMjYgMTA6MTE6MTIgKzAxMDANCk1JTUUtVmVyc2lvbjogMS4wDQpDb250ZW50LVR5cGU6IG11bHRp
cGFydC9taXhlZDsgYm91bmRhcnk9Ij09PT09PT09PT09PT09PTQ0MzEyMzM1MzkzNTQ1OTkxODg9PSINCg0KLS09PT09PT09PT09PT09PT00NDMxMjMz
NTM5MzU0NTk5MTg4PT0NCkNvbnRlbnQtVHlwZTogbXVsdGlwYXJ0L2FsdGVybmF0aXZlOw0KIGJvdW5kYXJ5PSI9PT09PT09PT09PT09PT0zNTMxODM4
MzYxNzk3NDk1MDEyPT0iDQoNCi0tPT09PT09PT09PT09PT09MzUzMTgzODM2MTc5NzQ5NTAxMj09DQpDb250ZW50LVR5cGU6IHRleHQvcGxhaW47IGNo
YXJzZXQ9InV0Zi04Ig0KQ29udGVudC1UcmFuc2Zlci1FbmNvZGluZzogOGJpdA0KDQpIaWVyIGlzdCBkYXMgQW5nZWJvdCBmw7xyIGRhcyBEYWNoLiBH
csO8w59lDQoNCi0tPT09PT09PT09PT09PT09MzUzMTgzODM2MTc5NzQ5NTAxMj09DQpNSU1FLVZlcnNpb246IDEuMA0KQ29udGVudC1UeXBlOiBtdWx0
aXBhcnQvcmVsYXRlZDsNCiBib3VuZGFyeT0iPT09PT09PT09PT09PT09NDMwNDMyMTIyNjQ5MTQ3NDU2OD09Ig0KDQotLT09PT09PT09PT09PT09PTQz
MDQzMjEyMjY0OTE0NzQ1Njg9PQ0KQ29udGVudC1UeXBlOiB0ZXh0L2h0bWw7IGNoYXJzZXQ9InV0Zi04Ig0KQ29udGVudC1UcmFuc2Zlci1FbmNvZGlu
ZzogN2JpdA0KDQo8cD5IaWVyIGlzdCA8Yj5kYXMgQW5nZWJvdDwvYj4uIDxpbWcgc3JjPSJjaWQ6bG9nbyIgd2lkdGg9IjEyMCI+PC9wPg0KDQotLT09
PT09PT09PT09PT09PTQzMDQzMjEyMjY0OTE0NzQ1Njg9PQ0KQ29udGVudC1UeXBlOiBpbWFnZS9wbmcNCkNvbnRlbnQtVHJhbnNmZXItRW5jb2Rpbmc6
IGJhc2U2NA0KQ29udGVudC1EaXNwb3NpdGlvbjogYXR0YWNobWVudDsgZmlsZW5hbWU9ImxvZ28ucG5nIg0KQ29udGVudC1JRDogPGxvZ28+DQpNSU1F
LVZlcnNpb246IDEuMA0KDQppVkJPUncwS0dncHNiMmR2DQoNCi0tPT09PT09PT09PT09PT09NDMwNDMyMTIyNjQ5MTQ3NDU2OD09LS0NCg0KLS09PT09
PT09PT09PT09PT0zNTMxODM4MzYxNzk3NDk1MDEyPT0tLQ0KDQotLT09PT09PT09PT09PT09PTQ0MzEyMzM1MzkzNTQ1OTkxODg9PQ0KQ29udGVudC1U
eXBlOiBhcHBsaWNhdGlvbi9wZGYNCkNvbnRlbnQtVHJhbnNmZXItRW5jb2Rpbmc6IGJhc2U2NA0KQ29udGVudC1EaXNwb3NpdGlvbjogYXR0YWNobWVu
dDsNCiBmaWxlbmFtZSowKj11dGYtOCcnQW5nZWJvdCUyMGYlQzMlQkNyJTIwZGFzJTIwRGFjaCUyQyUyMG5ldSUyMHVuZCUyMHNjaDsNCiBmaWxlbmFt
ZSoxKj0lQzMlQjZuZXIucGRmDQpNSU1FLVZlcnNpb246IDEuMA0KDQpKVkJFUmkweExqUWdjbTl2Wmc9PQ0KDQotLT09PT09PT09PT09PT09PTQ0MzEy
MzM1MzkzNTQ1OTkxODg9PQ0KQ29udGVudC1UeXBlOiBtZXNzYWdlL3JmYzgyMg0KQ29udGVudC1UcmFuc2Zlci1FbmNvZGluZzogOGJpdA0KTUlNRS1W
ZXJzaW9uOiAxLjANCkNvbnRlbnQtRGlzcG9zaXRpb246IGF0dGFjaG1lbnQNCg0KRnJvbTogeEBleGFtcGxlLmNvbQ0KU3ViamVjdDogSW5uZXINCkNv
bnRlbnQtVHlwZTogdGV4dC9wbGFpbjsgY2hhcnNldD0idXRmLTgiDQpDb250ZW50LVRyYW5zZmVyLUVuY29kaW5nOiA3Yml0DQpNSU1FLVZlcnNpb246
IDEuMA0KDQpJbm5lciB0ZXh0DQoNCi0tPT09PT09PT09PT09PT09NDQzMTIzMzUzOTM1NDU5OTE4OD09LS0NCg==`);

/** Two messages in a mailbox, by the `mailbox` of Python 3.13. The first one has a line "From here on it is a text." */
export const BOX_BY_PYTHON = from(`
RnJvbSBNQUlMRVItREFFTU9OIFdlZCBEZWMgMjMgMjI6NTI6MzkgMjAyNg0KRnJvbTogYUBleGFtcGxlLmNvbQ0KU3ViamVjdDogTWVzc2FnZSAxDQpE
YXRlOiBUdWUsIDIyIERlYyAyMDI2IDEwOjExOjEyICswMTAwDQpDb250ZW50LVR5cGU6IHRleHQvcGxhaW47IGNoYXJzZXQ9InV0Zi04Ig0KQ29udGVu
dC1UcmFuc2Zlci1FbmNvZGluZzogN2JpdA0KTUlNRS1WZXJzaW9uOiAxLjANCg0KSGVsbG8NCg0KPkZyb20gaGVyZSBvbiBpdCBpcyBhIHRleHQuDQo+
RnJvbSB0aGVyZSwgdG9vLg0KDQpGcm9tIE1BSUxFUi1EQUVNT04gV2VkIERlYyAyMyAyMjo1MjozOSAyMDI2DQpGcm9tOiBhQGV4YW1wbGUuY29tDQpT
dWJqZWN0OiBNZXNzYWdlIDINCkRhdGU6IFdlZCwgMjMgRGVjIDIwMjYgMTA6MTE6MTIgKzAxMDANCkNvbnRlbnQtVHlwZTogdGV4dC9wbGFpbjsgY2hh
cnNldD0idXRmLTgiDQpDb250ZW50LVRyYW5zZmVyLUVuY29kaW5nOiA3Yml0DQpNSU1FLVZlcnNpb246IDEuMA0KDQpTZWNvbmQNCg0K`);

/**
 * A message with two files and another message attached, in a compound file that Windows wrote: `StgCreateStorageEx`, called
 * from Python with `ctypes`. It has the streams and the numbers that Outlook puts into one, and sectors of 512 bytes.
 */
export const MESSAGE_BY_WINDOWS = unpacked(`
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`);

/** An appointment of an old Outlook, whose texts are in Windows-1252. Written in the same way, with sectors of 4,096 bytes. */
export const MEETING_BY_WINDOWS = unpacked(`
7dzBS9tQHAfwb2LtxFlXQYf0IDnKENfqpJ6cghbGGIjs4E06TaewJqWNg93K/oAd9C/wT9jNy2CX4VH/AWGD3XfbaTb7vde0ZIPWF9GD+v2E1+cvafn6
XhPBJO3Z6dj3o8+5H/jPElJohSNIR7UVa1oWsKO6FYZhZ3VItwqIiIiIiIjoXriQ/wFbsUZEREREREREd88GfFkCOFiDJ30dHxKdP3iMwe41/0GpH2Zs
vf5re3Mp/tz1zZL/9PDcGlDboxsJtmTxUEYVLvawI9V7+amOhlS+bClgFvk++dOwrE7+QI/n5IfbuZ0+vk3lN7CPN/IY4G2UtyVNLXPSCrrv5Qnsf+55
MJ23rFH+vEm+pWY8Fd17YZKtJmDSKP/ZjYw/fr9Iv/wCVqJ+re/41XgeJBi/mq9HBvnzKJrkJx6/2k/HL8lf7O5/l49f3aMzlGD8al8ZieXX5Hjz5VEd
d4Ecd678LqbHYf4K41d/J5rXeA7zKscfmM985jOf+cxnPvOZz/x7mB+/9t9p6Wg9EREREREREd0NtpPueb3eROYj9HcEjOrewpDubePXv1h/NbtSq/l7
XlB1vSDxuY/XdbdScT2n8qfu7JQbzmp5ezfJ61/+fufNOBvl/aqzcBPnZqaQ0/OT7dZFXU9E9TLQ1O/Asf3py8G5tQyrXTsnv75JPQVb15nuteOL56r+
meJnV4iIiIiIiMjcXw==`);

/** A part of a message with a signature around it, by the `SignedCms` of .NET 11. The certificate was made only for this. */
export const SIGNED_BY_NET = from(`
MIIBQAYJKoZIhvcNAQcCoIIBMTCCAS0CAQExDTALBglghkgBZQMEAgEwVQYJKoZIhvcNAQcBoEgERkNvbnRlbnQtVHlwZTogdGV4dC9wbGFpbjsgY2hh
cnNldD11dGYtOA0KDQpUaGUgcm9vZiBjb3N0cyAxLjI1MCDigqwuDQoxgcEwgb4CAQEwHDAPMQ0wCwYDVQQDEwRBbm5hAgkA448/s2x4WJMwCwYJYIZI
AWUDBAIBMAsGCSqGSIb3DQEBAQSBgHiu0VlpJGoJMVfy2GYhkIu4h9sfS099kcfP60ze2SM7z0NwVV24owSkPNNeHivVtSpqDhyfXxZC0VyA1JWv5S++
C8jbd41Fktj774xrApHRTzKSmzy7DGy7sA4ovbq/M6uXmGC7BbihQa/Kqg+ubAeihZE0mvvMlCTPSzO1KhqM`);

/** The same encrypted, by its `EnvelopedCms`. */
export const ENCRYPTED_BY_NET = from(`
MIIBTQYJKoZIhvcNAQcDoIIBPjCCAToCAQAxgbYwgbMCAQAwHDAPMQ0wCwYDVQQDEwRBbm5hAgkA448/s2x4WJMwDQYJKoZIhvcNAQEBBQAEgYBZQfav
n7n3CjkInN89opt5JO6nC/tGpezbeq20BNMyFqWG7e0uyVjsIVojU2IUOYBYLx9APx2kKKgdlPuIwLMWRDpVLgqwmQm5fr780L8Z5bU4pHJRtJFX0Ofi
gh4UdY1FwgZ+VVvmmWDXPLSsqfqP91WQICSe63J78M1yC4+duDB8BgkqhkiG9w0BBwEwHQYJYIZIAWUDBAEqBBAZDSDd7u8h/Z4Jm39MnOKxgFApe6Ca
Thhn2YFHPiaIftjua77TceyTIzBEGC0cLQaRCFtw08g8/cM9tudw1eL3blliLeN6PcJrTd02GuenzLT5DNYBElybQoGKCAbXM6WjhA==`);

/** A file with a signature around it, by its `SignedCms`. */
export const FILE_BY_NET = from(`
MIIBBQYJKoZIhvcNAQcCoIH3MIH0AgEBMQ0wCwYJYIZIAWUDBAIBMBwGCSqGSIb3DQEHAaAPBA0lUERGLTEuNCByb29mMYHBMIG+AgEBMBwwDzENMAsG
A1UEAxMEQW5uYQIJAOOPP7NseFiTMAsGCWCGSAFlAwQCATALBgkqhkiG9w0BAQEEgYBh9deJCL0OHeLItZiZxvx//WoHGGSewzDedTvF/pAKZXDSwIWh
ewEoVUDzMu+36GvSGTIs3F2cGzEXCmsRPRH+WfaEf8Q7NckYr06I6jhpV6unOQh4d7btXSz5scwlGOwqcKDTiLF9NEpvrZmU9/yRNXi8zcrO29gGeheY
y1bEFg==`);

/** A contact, by the `ContactManager.ConvertContactToVCardAsync` of Windows 11. */
export const CONTACT_BY_WINDOWS = lines(
    "BEGIN:VCARD",
    "VERSION:3.0",
    "N;CHARSET=utf-8:Gröne\\; Sohn\\, S.;Jürgen;;Dr.;",
    "FN;CHARSET=utf-8:Dr. Jürgen Gröne\\; Sohn\\, S.",
    "BDAY;VALUE=DATE:19850412",
    "ADR;TYPE=HOME;CHARSET=utf-8:;;Hauptstraße 5;Berlin;;10115;Germany",
    "TEL;TYPE=CELL,VOICE:+49 170 7654321",
    "TEL;TYPE=WORK,VOICE:+49 30 1234567",
    "EMAIL;TYPE=WORK,INTERNET:juergen@example.com",
    "TITLE:Head of roofs",
    "ORG:Dachbau GmbH;Sales",
    "NOTE:Second line follows\\nwith a comma\\, a semicolon\\; and a backslash \\\\ i",
    " n it",
    "NICKNAME:Jojo",
    "END:VCARD",
    "",
);
