import { link, esc, btn, icon, authenticatedFetch } from "./ui.js";
import "./chapters.css";

let catalog;
export async function showChapters(root, state, selected) {
  try {
    if (!catalog) {
      const response = await authenticatedFetch("/gita/index.json");
      if (!response.ok) throw Error();
      catalog = (await response.json()).chapters;
    }
    if (!root.isConnected) return;
    const read = state.chapters;
    if (!selected) {
      root.innerHTML = `<div class="line"><h2>Chapters</h2><small>${read.length} of 18 read</small></div><p>Read or listen to the full Hindi verse meanings.</p><ol>${catalog
        .map((c) => {
          const done = read.includes(c.number);
          const mins = Math.round(
            c.tracks.reduce((sum, t) => sum + t.duration, 0) / 60,
          );
          return `<li><span class="dot ${done ? "done" : ""}">${done ? icon("Check") : c.number}</span><a href="#chapter/${c.number}" aria-label="Read chapter ${c.number}: ${esc(c.english)}"><strong lang="hi">${esc(c.title)}</strong><small>${esc(c.english)} · ${c.verses} verses</small></a><a class="chapter-listen" href="#gita/${c.number}" aria-label="Listen to chapter ${c.number}">${icon("Play")}${mins} min</a></li>`;
        })
        .join("")}</ol>`;
      return;
    }
    const c = catalog[selected - 1];
    const done = read.includes(selected);
    root.innerHTML = `<div class="line">${link("book/gita", "All chapters", "ChevronLeft", "back")}${btn("light", "Night Light", "LampDesk", "quiet")}</div>
    <article><div class="tag">Bhagavad Gita · Chapter ${selected} of 18</div><h1 lang="hi">${esc(c.title)}</h1><p>${esc(c.english)}</p>
    ${link("gita/" + selected, "Listen to chapter " + selected, "Headphones")}
    ${c.tracks.map((t) => `<section><h3>${t.start === t.end ? "Verse " + t.start : "Verses " + t.start + "–" + t.end}</h3><div lang="hi" class="passage">${esc(t.text.replace(/^(?:श्रीमद्भगवद्गीता। हिंदी भावार्थ।\n)?अध्याय [^\n]+\n/, ""))}</div></section>`).join("")}
    <div class="chapter-actions">${btn("read-chapter", done ? "Chapter read" : "Mark chapter as read", "Check", done ? "outline" : "primary")}${selected < 18 ? link("chapter/" + (selected + 1), "Next chapter →", "", "quiet") : link("journey", "View journey", "", "quiet")}</div>
    <small>Hindi meanings from <a href="https://readgita.com/chapter-${selected}" target="_blank" rel="noopener">ReadGita.com</a> · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a></small></article>`;
    if (done) root.querySelector("[data-act=read-chapter]").disabled = true;
    return true;
  } catch {
    root.innerHTML = `<p role="alert">Couldn’t load chapters. Check your connection.</p>${btn("reload", "Retry")}`;
  }
}
