import { test, expect } from "bun:test";
import { readProgress, recordVisit, mergeProgress } from "../src/progress.js";
import { chapterLengths, listening } from "../src/listening.js";
import gita from "../public/gita/index.json";

test("reading a book again preserves start order and updates the resume position", () => {
  const state = readProgress();
  recordVisit(state, "veda", "read", 0, 100);
  recordVisit(state, "gita", "audio", null, 200);
  recordVisit(state, "veda", "read", 2, 300);
  const restored = readProgress(JSON.parse(JSON.stringify(state)));
  expect(restored.history.veda).toEqual({
    chapter:null,
    started: 100,
    updated: 300,
    mode: "read",
    index: 2,
  });
  expect(restored.history.gita.started).toBe(200);
});

test("older progress retains evidence without invented dates or listening credit", () => {
  const legacy = readProgress({
    done: ["veda:0", "veda:1"],
    last: { book: "upanishads", index: 3 },
    gita: { chapter: 17, seconds: 40 },
  });
  expect(Object.keys(legacy.history)).toEqual(["veda", "upanishads", "gita"]);
  expect(legacy.history.veda.started).toBe(0);
  expect(legacy.gita.percent).toBe(0);
});

test("parallel visits merge and shared audio is counted once", () => {
  const base = readProgress(),
    a = readProgress(),
    b = readProgress();
  recordVisit(a, "veda", "read", 0, 100);
  recordVisit(b, "gita", "audio", null, 200);
  a.gita = { chapter: 1, seconds: 160, listened: { 1: [0, 160000] } };
  b.gita = { chapter: 1, seconds: 200, listened: { 1: [100000, 200000] } };
  const merged = mergeProgress(base, a, b);
  expect(merged.gita.listened[1]).toEqual([0, 200000]);
  expect(merged.gita.percent).toBe(3);
  expect(Object.keys(merged.history).length).toBe(2);
});

test("only full playback reaches 100% and chapter lengths match published media", () => {
  const lengths = gita.chapters.map((c) =>
    Math.round(c.tracks.reduce((a, t) => a + t.duration, 0) * 1000),
  );
  expect(chapterLengths).toEqual(lengths);
  const listened = Object.fromEntries(
    lengths.map((len, i) => [i + 1, [0, len]]),
  );
  expect(listening({ chapter: 18, seconds: 55, listened }).percent).toBe(100);
  listened[1][0] = 1000;
  expect(listening({ chapter: 18, seconds: 55, listened }).percent).toBe(99);
});
