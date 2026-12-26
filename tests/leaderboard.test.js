import { expect, test } from "bun:test";
import { statsFor } from "../stats.js";
import { chapterLengths } from "../src/listening.js";
const all = chapterLengths.map((_, i) => i + 1);
const listened = Object.fromEntries(
  chapterLengths.map((length, i) => [i + 1, [0, length]]),
);
const gita = { chapter: 18, seconds: 3, listened };
test("Gita reading, listening and mixed coverage count at most one book", () => {
  expect(statsFor({ gita }, [])).toMatchObject({ books: 1, minutes: 102 });
  expect(statsFor({ gita, chapters: all }, []).books).toBe(1);
  const partial = { ...gita, listened: { 1: listened[1] } };
  expect(statsFor({ gita: partial, chapters: all.slice(1) }, []).books).toBe(1);
  expect(statsFor({ gita: partial, chapters: all.slice(2) }, []).books).toBe(0);
  expect(statsFor({ gita: { ...gita, listened: {} } }, []).minutes).toBe(0);
});
test("previews and incomplete uploads do not count as books", () => {
  const done = Array.from({ length: 5 }, (_, i) => "veda:" + i);
  const uploads = [{ id: "story", total: 2 }];
  const progress = { done, readingSeconds: 119 };
  expect(statsFor(progress, uploads)).toEqual({
    lessons: 5,
    minutes: 1,
    books: 0,
  });
  done.push("story:0", "story:0");
  expect(statsFor(progress, uploads).books).toBe(0);
  done.push("story:1");
  expect(statsFor(progress, uploads).books).toBe(1);
  expect(statsFor(progress, []).books).toBe(0);
});
