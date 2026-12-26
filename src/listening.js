export const chapterLengths = [
  374074, 636080, 356599, 364460, 264909, 411351, 250462, 252446, 317361,
  348290, 552177, 180009, 295392, 230922, 195108, 220683, 247746, 665234,
];

export function coverage(ranges, duration) {
  const pairs = [];
  for (let i = 0; i + 1 < ranges.length; i += 2) {
    const start = ranges[i],
      end = ranges[i + 1];
    if (
      Number.isInteger(start) &&
      Number.isInteger(end) &&
      start >= 0 &&
      start < end &&
      end <= duration
    )
      pairs.push([start, end]);
  }
  const merged = [];
  for (const [start, end] of pairs.sort((a, b) => a[0] - b[0])) {
    const last = merged.at(-1);
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }
  if (merged.length > 64) {
    merged.sort(([a, b], [c, d]) => d - c - (b - a));
    merged.length = 64;
    merged.sort((a, b) => a[0] - b[0]);
  }
  return merged.flat();
}

export function listening(position, other) {
  if (
    !Number.isInteger(position?.chapter) ||
    !chapterLengths[position.chapter - 1] ||
    !Number.isFinite(position.seconds)
  )
    return;
  const listened = {};
  let total = 0,
    heard = 0;
  chapterLengths.forEach((length, i) => {
    total += length;
    const combined = [position, other].flatMap((item) => {
      const ranges = item?.listened?.[i + 1];
      return Array.isArray(ranges)
        ? ranges.slice(0, Math.min(128, ranges.length - (ranges.length % 2)))
        : [];
    });
    const ranges = coverage(combined, length);
    if (ranges.length) listened[i + 1] = ranges;
    for (let j = 0; j < ranges.length; j += 2)
      heard += ranges[j + 1] - ranges[j];
  });
  return {
    chapter: position.chapter,
    seconds: Math.max(
      0,
      Math.min(chapterLengths[position.chapter - 1] / 1000, position.seconds),
    ),
    listened,
    percent: Math.floor((100 * heard) / total),
  };
}
