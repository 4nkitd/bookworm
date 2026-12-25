import { expect, test } from "bun:test";
import { readProgress, progressSync, mergeProgress } from "../src/progress.js";

test("two tabs preserve independently edited preferences, bookmarks, and reflections", async () => {
  const owner = {
    email: "reader@example.test",
    state: readProgress({ done: ["gita:0"], marks: ["veda:0"] }),
  };
  const api = async (path, body) => {
    if (path === "me") return owner;
    if (body.revision !== owner.state._revision)
      throw Object.assign(new Error("stale"), { status: 409 });
    owner.state = { ...body.state, _revision: body.revision + 1 };
    return { revision: owner.state._revision };
  };
  const a = progressSync(owner, api),
    b = progressSync(owner, api);
  const left = readProgress(owner.state),
    right = readProgress(owner.state);
  left.voices.en = "aditi_en_stories";
  left.notes["gita:0"] = "Review";
  left.done.push("gita:1");
  right.theme = "night";
  right.marks = [];
  right.done.push("veda:1");
  await a(structuredClone(left));
  await b(structuredClone(right));
  left.lang = "hr";
  left.gita = {chapter: 4, seconds: 65.25};
  await a(left);
  expect(owner.state).toMatchObject({
    lang: "hr",
    gita: {chapter: 4, seconds: 65.25},
    theme: "night",
    voices: { en: "aditi_en_stories" },
    notes: { "gita:0": "Review" },
    marks: [],
    done: ["gita:0", "gita:1", "veda:1"],
    _revision: 3,
  });
});

test("older snapshots use defaults and revisions keep only recent translation entries", () => {
  const current = readProgress({
    theme: "old",
    done: null,
    voices: null,
    marks: ["a", "a"],
    lang: "unavailable",
  });
  expect(current).toMatchObject({
    theme: "day",
    done: [],
    voices: {},
    marks: ["a"],
    lang: "hi",
  });
  const changes = readProgress(current);
  for (let i = 0; i < 50; i++) changes.translations["a:" + i] = "text";
  const merged = mergeProgress(current, changes, current);
  expect(Object.keys(merged.translations)).toHaveLength(30);
  expect(merged.translations["a:49"]).toBe("text");
});
