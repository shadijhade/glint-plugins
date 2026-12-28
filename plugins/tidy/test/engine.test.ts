// Pure unit tests for classification, safety guardrails, name polishing, topic clustering, and custom rules.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Item } from "glint";
import { polishName } from "../tidy/clean-name.ts";
import { clusterFiles } from "../tidy/clusters.ts";
import { broadKind, classifyFile, originalNameOfCopy } from "../tidy/kinds.ts";
import { expandTemplate, exportRulesJson, matchesNamePattern, parseRulesJson } from "../tidy/rules.ts";
import { isValidName, validateRelativeFolder, validateRename } from "../tidy/safety.ts";

function fakeItem(name: string, modified = new Date("2026-12-15T10:00:00Z"), size = 1024): Item {
    const dot = name.lastIndexOf(".");
    const stem = dot > 0 ? name.slice(0, dot) : name;
    const type = dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
    return {
        path: `C:\\Downloads\\${name}`,
        name,
        stem,
        type,
        parent: "C:\\Downloads",
        size,
        modified,
        isFolder: false,
        isLink: false,
        isHidden: false,
        isOnline: false,
    } as Item;
}

test("classifies screenshots, paperwork, installers, temp files, and preserves desktop.ini", () => {
    assert.equal(classifyFile(fakeItem("Screenshot 2026-12-28 101500.png")), "screenshot");
    assert.equal(classifyFile(fakeItem("لقطة شاشة 2026.png")), "screenshot");
    assert.equal(classifyFile(fakeItem("微信截图_20261228.png")), "screenshot");
    assert.equal(classifyFile(fakeItem("Acme_Invoice_2026.pdf")), "paperwork");
    assert.equal(classifyFile(fakeItem("Rechnung_Dezember.pdf")), "paperwork");
    assert.equal(classifyFile(fakeItem("app-setup-x64.zip")), "installer");
    assert.equal(classifyFile(fakeItem("GlintSetup.msi")), "installer");
    assert.equal(classifyFile(fakeItem("movie.mp4.crdownload")), "unfinished");
    assert.equal(classifyFile(fakeItem("desktop.ini")), "code");
    assert.equal(broadKind(fakeItem("Screenshot 2026-12-28.png")), "picture");
    assert.equal(broadKind(fakeItem("Acme_Invoice_2026.pdf")), "document");
});

test("detects duplicate download names without mistaking years for copy numbers", () => {
    assert.equal(originalNameOfCopy(fakeItem("report (1).pdf")), "report.pdf");
    assert.equal(originalNameOfCopy(fakeItem("notes - Copy.txt")), "notes.txt");
    assert.equal(originalNameOfCopy(fakeItem("Copy of Copy of budget.xlsx")), "budget.xlsx");
    assert.equal(originalNameOfCopy(fakeItem("Annual Report (2026).pdf")), null);
});

test("safety guardrails block invalid names, program hijacking, protected files, and path traversal", () => {
    assert.equal(isValidName("CON.txt"), false);
    assert.equal(isValidName("trailing."), false);
    assert.equal(isValidName("valid report.pdf"), true);

    const pdf = fakeItem("invoice.pdf");
    assert.deepEqual(validateRename(pdf, "2026-12 Acme Invoice"), { ok: true, name: "2026-12 Acme Invoice.pdf" });
    assert.equal(validateRename(pdf, "invoice.exe").ok, false);
    assert.equal(validateRename(pdf, "invoice.ps1").ok, false);
    assert.equal(validateRename(pdf, "sub\\invoice.pdf").ok, false);
    assert.equal(validateRename(fakeItem("notes.txt"), "opencode.json").ok, false);
    assert.equal(validateRename(fakeItem("notes.txt"), "desktop.ini").ok, false);

    assert.deepEqual(validateRelativeFolder("Paperwork/2026/"), { ok: true, folder: "Paperwork\\2026" });
    assert.equal(validateRelativeFolder("..\\Outside").ok, false);
    assert.equal(validateRelativeFolder("D:\\Elsewhere").ok, false);
    assert.equal(validateRelativeFolder("a\\b\\c\\d\\e\\f\\g\\h\\i").ok, false);
});

test("name polish decodes URLs, cleans copy chains and double extensions, and prefixes dates once", () => {
    const ugly = fakeItem("Copy of Quarterly%20Report___final.pdf.pdf", new Date(2026, 11, 28));
    const polished = polishName(ugly, { caseStyle: "title", addDatePrefix: true, stripCopyNumbers: true });
    assert.equal(polished.changed, true);
    assert.equal(polished.name, "2026-12-28 Quarterly Report Final.pdf");

    const alreadyDated = fakeItem("2026-12-28_Q4_API_notes.md", new Date(2026, 11, 28));
    const kept = polishName(alreadyDated, { caseStyle: "title", addDatePrefix: true, stripCopyNumbers: false });
    assert.equal(kept.name, "2026-12-28 Q4 API Notes.md");

    const kebab = polishName(fakeItem("My Awesome File (1).png"), {
        caseStyle: "kebab",
        addDatePrefix: false,
        stripCopyNumbers: true,
    });
    assert.equal(kebab.name, "my-awesome-file.png");
});

test("topic clusterer groups shared project prefixes, reuses existing folders, and leaves stragglers alone", () => {
    const files = [
        fakeItem("acme_logo_v1.png"),
        fakeItem("acme-brief.pdf"),
        fakeItem("acme_invoice.pdf"),
        fakeItem("rome_trip_hotel.pdf"),
        fakeItem("rome_trip_flights.pdf"),
        fakeItem("IMG_4812.jpg"),
        fakeItem("IMG_4813.jpg"),
        fakeItem("solo_random.txt"),
    ];
    const existing = new Map([["acme", "ACME"]]);
    const assigned = clusterFiles(files, existing, 2);
    const byName = new Map(assigned.map((a) => [a.item.name, a.folder]));

    assert.equal(byName.get("acme_logo_v1.png"), "ACME");
    assert.equal(byName.get("acme-brief.pdf"), "ACME");
    assert.equal(byName.get("acme_invoice.pdf"), "ACME");
    assert.equal(byName.get("rome_trip_hotel.pdf"), "Rome Trip");
    assert.equal(byName.get("rome_trip_flights.pdf"), "Rome Trip");
    assert.equal(byName.has("IMG_4812.jpg"), false);
    assert.equal(byName.has("solo_random.txt"), false);
});

test("custom rule patterns, templates, and JSON import/export validate cleanly", () => {
    assert.equal(matchesNamePattern("Acme_Invoice_2026.pdf", "*invoice*"), true);
    assert.equal(matchesNamePattern("IMG_4812.jpg", "/^IMG_\\d+/i"), true);
    assert.equal(matchesNamePattern("notes.txt", "/^IMG_\\d+/i"), false);

    const item = fakeItem("Quarterly_Report.pdf", new Date(2026, 2, 9));
    assert.equal(expandTemplate("Finance\\{year}\\{month}", item, "C:\\Downloads"), "Finance\\2026\\03");
    assert.equal(expandTemplate("{date} {kebab}", item, "C:\\Downloads"), "2026-03-09 quarterly-report");

    const json = exportRulesJson([
        {
            id: "r1",
            name: "Invoices",
            enabled: true,
            when: { kind: "paperwork", minAgeDays: 7 },
            then: { kind: "both", folder: "Paperwork\\{year}", rename: "{date} {clean}" },
        },
    ]);
    const parsed = parseRulesJson(json);
    assert.equal(parsed.length, 1);
    assert.equal(parsed[0].name, "Invoices");

    assert.throws(() => parseRulesJson("{bad json"), /valid JSON/);
    assert.throws(() => parseRulesJson(JSON.stringify([{ name: "Missing", then: { kind: "move" } }])), /destination folder/);
});
