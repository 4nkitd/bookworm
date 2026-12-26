import { bar, cover, esc, icon, link } from "./ui.js";
import "./library.css";

export const bookUrl = (b) => `book/${encodeURIComponent(b.id)}`;
export const lessonUrl = (b, n) => `read/${encodeURIComponent(b.id)}/${n}`;
export const isPreview = (b) => ["veda", "upanishads"].includes(b.id);
export function format(b) {
  if (b.id === "gita") return "Hindi · Full text & audio";
  return isPreview(b) ? "Preview" : "Private upload";
}
export function readingIndex(b, state) {
  const id = b.id,
    entry = state.history[id];
  const saved =
    entry?.index ?? (state.last?.book === id ? state.last.index : null);
  if (Number.isInteger(saved) && b.lessons[saved]) return saved;
  const done = new Set(state.done);
  return Math.max(
    0,
    b.lessons.findIndex((_, i) => !done.has(`${id}:${i}`)),
  );
}
export function recent(books, state) {
  return books
    .filter((b) => state.history[b.id])
    .sort(
      (a, b) =>
        state.history[b.id].updated - state.history[a.id].updated ||
        Number(b.id === state.last?.book) - Number(a.id === state.last?.book),
    )[0];
}
export function listeningNow(b, state) {
  return b.id === "gita" && state.gita && state.history.gita?.mode === "audio";
}
export function audioLabel(gita) {
  if (!gita) return "18 chapters · 700 verses";
  const label = gita.percent
    ? `${gita.percent}% listened`
    : Object.keys(gita.listened || {}).length
      ? "Less than 1% listened"
      : "Position saved";
  return `${label} · Chapter ${gita.chapter}`;
}
export function studyLabel(b) {
  const type =
    b.id === "gita"
      ? "guided lesson"
      : isPreview(b)
        ? "preview lesson"
        : "lesson";
  return type + (b.lessons.length === 1 ? "" : "s");
}
export function shelfCard(b, state, count, compact = false) {
  const full = b.id === "gita";
  const label = format(b);
  const total = b.lessons.length;
  const amount = count(b);
  const details = full
    ? audioLabel(state.gita)
    : amount
      ? `${amount} of ${total} lessons · ${Math.floor((100 * amount) / total)}%`
      : `${total} ${total === 1 ? "lesson" : "lessons"}`;
  const percent = full
    ? state.gita?.percent
    : Math.floor((100 * amount) / total);
  const info = `<div class="book-info"><span class="format">${icon(full ? "Headphones" : "BookOpen")}${label}</span><h3>${esc(b.title)}</h3><small>${details}</small>${percent ? bar(percent) : ""}${compact ? "" : `<span class="open-book">${full ? "Listen or study" : isPreview(b) ? "View preview" : "Open book"} ${icon("ChevronRight")}</span>`}</div>`;
  return `<a class="card book-card" href="#${bookUrl(b)}" data-title="${esc(b.title)}" data-subtitle="${esc((b.subtitle || "") + " " + label)}" aria-label="${esc(b.title)} · ${label} · ${details}">${cover(b)}${info}</a>`;
}
export function timeline(books, state, count) {
  const byId = new Map(books.map((book) => [book.id, book]));
  const ordered = Object.entries(state.history)
    .filter(([id]) => byId.has(id))
    .sort((a, b) => a[1].started - b[1].started);
  if (!ordered.length)
    return `<div class="empty-history card"><img src="/worm.svg" alt=""><h2>Start your first book</h2><p>Read a chapter, try a lesson or start listening. Your books will appear here in order.</p>${link("shelf", "Browse the bookshelf", "LibraryBig")}</div>`;
  const latest = recent(books, state);
  return `<div class="history"><div class="line"><h2>Reading history</h2>${link("shelf", "Bookshelf", "LibraryBig", "outline")}</div><p>Books in the order you started them, earliest first.</p>
    <ol>${ordered
      .map(([id, entry], i) => {
        const b = byId.get(id),
          done = count(b),
          total = b.lessons.length,
          audio = id === "gita" && state.gita;
        const reading = entry.index !== null || done || entry.mode === "read";
        const date = entry.started
          ? new Date(entry.started).toLocaleDateString(undefined, {
              day: "numeric",
              month: "short",
              year: "numeric",
            })
          : null;
        const resumeAudio = listeningNow(b, state);
        const resumeChapter = entry.mode === "chapter" && entry.chapter;
        const label = resumeChapter
          ? "Resume chapter"
          : resumeAudio
            ? "Resume audio"
            : done === total
              ? "Review lessons"
              : "Resume lesson";
        const target = resumeChapter
          ? "chapter/" + entry.chapter
          : resumeAudio
            ? "gita"
            : lessonUrl(b, readingIndex(b, state));
        return `<li><span class="dot">${i + 1}</span><div class="card history-card"><a class="history-cover" href="#${bookUrl(b)}">${cover(b)}</a><div class="history-info">
      <small>${date ? "Started " + esc(date) : "Earlier activity"}${latest === b ? " · Last opened" : ""}</small>
      <h2>${link(bookUrl(b), esc(b.title), "", "")}</h2>
      ${audio ? `<div>Hindi audiobook · ${audioLabel(audio)}</div>${bar(audio.percent || 0)}` : ""}
      ${id === "gita" && (entry.chapter || state.chapters.length) ? `<div>${state.chapters.length} of 18 chapters read</div>${bar((100 * state.chapters.length) / 18)}` : ""}
      ${reading ? `<div>${done} of ${total} ${studyLabel(b)} complete · ${Math.floor((100 * done) / total)}%</div>${bar(Math.floor((100 * done) / total))}` : ""}
      </div><div class="history-actions">${link(target, label, resumeAudio ? "Headphones" : "BookOpen")}${link(bookUrl(b), "Book details", "", "quiet")}</div></div></li>`;
      })
      .join(
        "",
      )}</ol>${ordered.some(([, e]) => !e.started) ? "<small>Earlier activity predates start-date tracking. Its exact order is unknown.</small>" : ""}</div>`;
}
