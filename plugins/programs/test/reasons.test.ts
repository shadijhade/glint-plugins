// Tests what a person reads when winget or Scoop has failed.

import assert from "node:assert/strict";
import { test } from "node:test";
import { outcomeOfScoop, outcomeOfWinget } from "../reasons.ts";

test("winget's codes become reasons that say what to do", () => {
    const text = (code: number) => outcomeOfWinget({ lines: ["What winget wrote last"], code }).text;
    assert.equal(text(0x8a150101), "It is running. Close it, then try again");
    assert.equal(text(0x8a15010a), "Restart Windows first, then try again");
    assert.equal(text(0x8a150105), "The disk is full");
    assert.equal(text(0x8a15002b), "Nothing newer fits this PC");
    // For one that isn't known here, winget has words in the language of Windows.
    assert.equal(text(0x8a15ffff), "What winget wrote last");
});

test("whatever isn't known to be done has failed", () => {
    const isDone = (code: number, ...lines: string[]) => outcomeOfWinget({ lines, code }).isDone;
    assert.ok(!isDone(0x8a15ffff, "What winget wrote last"));
    assert.ok(!isDone(0x8a150101));
    assert.ok(!isDone(0x8a150006, "Installer failed with exit code: 1602"));
    assert.ok(!isDone(0x8a150006, "Installer failed with exit code: 77"));
    assert.ok(!isDone(1));
});

test("a program is updated though Windows still has to be restarted", () => {
    const outcome = outcomeOfWinget({ lines: [], code: 0x8a150109 });
    assert.deepEqual([outcome.isDone, outcome.text], [true, "Restart Windows to finish it"]);
    assert.ok(outcomeOfWinget({ lines: [], code: 0 }).isDone);
});

test("when an installer fails, its own code says more than winget's", () => {
    const text = (line: string) =>
        outcomeOfWinget({ lines: [line, "The log is at: C:\\Logs\\a.log", ""], code: 0x8a150006 }).text;
    assert.equal(
        text("Installer failed with exit code: 1618"),
        "Another installation is under way. Try again when that is done",
    );
    assert.equal(text("安装程序失败，退出代码为：1602"), "It was cancelled");
    assert.equal(text("Installer failed with exit code: 77"), "Its own installer failed, with the code 77");
});

test("Scoop fails with the code 0, so what it writes counts", () => {
    const outcome = (...lines: string[]) => outcomeOfScoop({ lines, code: 0 }, "a");
    assert.ok(
        outcome("Installing 'a' (1.0) [64bit]", "'a' (1.0) was installed successfully!", "Notes", "-----").isDone,
    );
    assert.ok(outcome("WARN  The latest version of 'a' (1.0) is already installed.").isDone);
    assert.equal(
        outcome("ERROR Couldn't remove '~\\scoop\\apps\\a\\1.0'; it may be in use.").text,
        "One of its files is in use. Close what uses it, then try again",
    );
    assert.equal(
        outcome("Uninstalling 'a' (1.0).", "ERROR Exit code was 3!", "Uninstallation aborted.").text,
        "Exit code was 3!",
    );
    assert.equal(outcome("Couldn't find manifest for 'b' from 'main' bucket").text, "Scoop doesn't know it any more");
    assert.deepEqual(outcome(), { isDone: false, text: "It didn't say why" });
});

test("what a program says of itself is no failure of Scoop's, and what is installed before it no success", () => {
    // Scoop shows the notes of btop-lhm and gitlab-runner so.
    const installed = [
        "Installing 'lib' (1.0) [64bit] from 'main' bucket",
        "'lib' (1.0) was installed successfully!",
        "Notes",
        "-----",
        "This application requires admin rights to run.",
        "If git isn't installed system-wide, run 'scoop install git --global' as admin",
        "-----",
    ];
    assert.ok(outcomeOfScoop({ lines: installed, code: 0 }, "lib").isDone);
    const words = ["Scoop was updated successfully!", ...installed.slice(0, 2), "ERROR Exit code was 3!"];
    assert.deepEqual(outcomeOfScoop({ lines: words, code: 0 }, "app"), { isDone: false, text: "Exit code was 3!" });
});
