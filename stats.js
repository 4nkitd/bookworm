import { chapterLengths, listening } from "./src/listening.js";

export function statsFor(state, books) {
  const done = new Set(Array.isArray(state?.done) ? state.done : []);
  const chapters = new Set(
    Array.isArray(state?.chapters) ? state.chapters : [],
  );
  const audio = listening(state?.gita);
  let heard = 0;
  const finished = chapterLengths.map((duration, i) => {
    const ranges = audio?.listened[i + 1] || [];
    let played = 0;
    for (let j = 0; j < ranges.length; j += 2)
      played += ranges[j + 1] - ranges[j];
    heard += played;
    return chapters.has(i + 1) || played === duration;
  });
  let completed = Number(finished.every(Boolean));
  for (const { id, total } of books) {
    if (!Number.isInteger(total) || total < 1 || total > 3000) continue;
    let i = 0;
    while (i < total && done.has(`${id}:${i}`)) i++;
    if (i === total) completed++;
  }
  const seconds = Number.isSafeInteger(state?.readingSeconds)
    ? Math.max(0, state.readingSeconds)
    : 0;
  return {
    books: completed,
    minutes: Math.floor((seconds + heard / 1000) / 60),
    lessons: done.size,
  };
}
