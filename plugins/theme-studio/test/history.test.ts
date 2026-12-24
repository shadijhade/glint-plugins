import assert from "node:assert/strict";
import { test } from "node:test";
import { added, after, before, begun, type Change, type History, hereIn, keeping, wentTo } from "../making/history.ts";
import { plain } from "../making/theme.ts";

const change = (label: string, at: number, joins?: string): Change => {
    return { theme: plain(label), isDark: false, label, at, joins };
};
const labels = ({ moments }: History) => moments.map(({ label }) => label);

test("one goes back and on again", () => {
    let history = begun(change("First", 0));
    assert.equal(before(history), undefined);
    history = added(added(history, change("Red", 10)), change("Blue", 20));
    assert.equal(before(history)?.label, "Red");
    history = wentTo(history, before(history)!.id);
    assert.equal(hereIn(history).label, "Red");
    assert.equal(after(history)?.label, "Blue");
});

test("what was ahead is still there after a change", () => {
    let history = added(added(begun(change("First", 0)), change("Red", 10)), change("Blue", 20));
    history = added(wentTo(history, 1), change("Green", 30));
    assert.deepEqual(labels(history), ["First", "Red", "Blue", "Green"]);
    assert.equal(before(history)?.label, "First");
    assert.equal(after(wentTo(history, 1))?.label, "Green");
});

test("one goes on to where one went back from, not to what is newest", () => {
    let history = added(begun(change("First", 0)), change("Red", 10));
    history = added(wentTo(history, 1), change("Green", 20));
    history = wentTo(wentTo(history, 2), 1);
    assert.equal(after(history)?.label, "Red");
    assert.equal(after(wentTo(wentTo(history, 3), 1))?.label, "Green");
});

test("a drag is one change", () => {
    let history = begun(change("First", 0));
    for (const at of [100, 200, 1_500, 2_900]) history = added(history, change(`Turned ${at}`, at, "turn"));
    assert.deepEqual(labels(history), ["First", "Turned 2900"]);
    assert.equal(before(history)?.label, "First");
    // A while later it is another one, and so is one of another kind.
    history = added(history, change("Turned again", 9_000, "turn"));
    history = added(history, change("Lighter", 9_100, "light"));
    assert.deepEqual(labels(history), ["First", "Turned 2900", "Turned again", "Lighter"]);
});

test("the oldest go, but for the first and those that are kept", () => {
    let history = begun(change("First", 0));
    history = keeping(added(history, change("Kept", 1)), 2, true);
    for (let at = 2; at < 400; at += 1) history = added(history, change(String(at), at));
    assert.equal(history.moments.length, 100);
    assert.deepEqual(labels(history).slice(0, 2), ["First", "Kept"]);
    // From the newest one still gets to the first.
    let steps = 0;
    while (before(history)) {
        history = wentTo(history, before(history)!.id);
        steps += 1;
    }
    assert.equal(hereIn(history).label, "First");
    assert.equal(steps, 99);
});
