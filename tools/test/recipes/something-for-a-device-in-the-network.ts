import assert from "node:assert/strict";
import { test } from "node:test";
import { startGlint } from "glint/test";
import manifest from "../plugin.json" with { type: "json" };
import plugin from "../main.ts";

test("a model goes to the printer that was chosen", async () => {
    const got: string[] = [];
    const network = async (request: Request) => {
        const { hostname, port, pathname } = new URL(request.url);
        assert.equal(port, "7125");
        // The third one answers there too, but it is no printer.
        if (hostname === "192.168.1.30") return new Response("Hello", { status: 404 });
        if (pathname === "/printer/info") return Response.json({ result: { hostname: `printer-${hostname.at(-1)}` } });
        assert.equal(pathname, "/server/files/upload");
        const file = (await request.formData()).get("file") as File;
        got.push(`${hostname} ${file.name} ${await file.text()}`);
        return Response.json({}, { status: 201 });
    };
    const glint = await startGlint({
        plugin,
        manifest,
        network,
        nearby: ["192.168.1.7", "192.168.1.8", "192.168.1.30"],
        files: { "C:\\Prints\\boat.gcode": "G28" },
    });
    const page = await glint.run("Send to a 3D printer…", "C:\\Prints\\boat.gcode");
    assert.deepEqual(page.buttons, ["printer-7", "printer-8"]);
    await page.press("printer-8");
    assert.deepEqual(got, ["192.168.1.8 boat.gcode G28"]);
    assert.deepEqual([page.notices, page.isOpen], [["printer-8 has it"], false]);
});

test("without one, the page says so", async () => {
    const files = { "C:\\Prints\\boat.gcode": "G28" };
    const glint = await startGlint({ plugin, manifest, files });
    const page = await glint.run("Send to a 3D printer…", "C:\\Prints\\boat.gcode");
    assert.deepEqual([page.buttons, page.texts], [[], ["No printer with Klipper answers in your network."]]);
});
