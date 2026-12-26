import "./style.css";
import { voices } from "../voices.js";
import { mountReminders } from "./reminders.js";
import { mountAnswer, mountLearning } from "./learning.js";
import { readProgress, progressSync, recordVisit } from "./progress.js";
import {
  bookUrl as path,
  lessonUrl,
  recent,
  readingIndex,
  shelfCard,
  timeline,
  format,
  audioLabel,
  listeningNow,
  isPreview,
} from "./library.js";
import { mountGoogle } from "./google.js";
import { registerUpdates } from "./updates.js";
import { shareJourney } from "./share-journey.js";
import { mountLeaderboard } from "./leaderboard.js";
import { statsFor } from "../stats.js";
import { showChapters } from "./chapters.js";
import { mountAudiobook } from "./audiobook.js";
import { mountPicker } from "./language-picker.js";
import { englishNames, bcp47 } from "../languages.js";
import {
  $,
  esc,
  icon,
  choices,
  languages,
  btn,
  link,
  logo,
  bar,
  cover,
  symbol,
  modal,
  dialog,
  api,
  toast,
  landscape,
} from "./ui.js";

const app = $("#app");
let sync,
  unsynced = false,
  storageWarning = "",
  shelfError = "";
function local() {
  try {
    return readProgress(JSON.parse(localStorage.getItem("guest")));
  } catch {
    storageWarning =
      "We couldn’t open the saved guest session. You can still read.";
    return readProgress();
  }
}
let user,
  curated = [],
  uploads = [],
  state = local(),
  pending = Promise.resolve(),
  current,
  idx,
  route,
  filter = "All books",
  install;
const all = () => [...curated, ...uploads];
const find = (id) => all().find((b) => b.id === id);
const lid = (b, n) => `${b.id}:${n}`;
const count = (b) => {
  const complete = new Set(state.done);
  return b.lessons.filter((l, i) => complete.has(lid(b, i))).length;
};
const percent = (b) => Math.floor((count(b) * 100) / b.lessons.length);
const next = (b) => {
  const complete = new Set(state.done);
  return Math.max(
    0,
    b.lessons.findIndex((l, i) => !complete.has(lid(b, i))),
  );
};
const voice = (lang) =>
  voices[lang]?.find((v) => v.id === state.voices[lang]) || voices[lang]?.[0];
const languageLabels = Object.fromEntries(
  Object.entries(languages).map(([code, name]) => [
    code,
    code === "en" ? name : `${name} · ${englishNames[code]}`,
  ]),
);
const quickLanguages = () =>
  ["hi", "en", "hr"].includes(state.lang)
    ? ["hi", "en", "hr"]
    : [state.lang, "hi", "en"];
const bundled = (lang, preview = false) =>
  Boolean(
    voices[lang] &&
    voice(lang).id === voices[lang][0].id &&
    (preview || curated.includes(current)),
  );
const date = (delta = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + delta);
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
};
function streak() {
  let n = 0;
  const offset = state.days.includes(date()) ? 0 : 1;
  while (state.days.includes(date(-n - offset))) n++;
  return n;
}
let noteTimer;
function save() {
  clearTimeout(noteTimer);
  noteTimer = undefined;
  if (!user) {
    try {
      localStorage.setItem("guest", JSON.stringify(state));
    } catch {
      storageWarning =
        "Guest progress is only available in this tab. Browser storage is unavailable.";
      toast(storageWarning);
    }
    return;
  }
  const snapshot = structuredClone(state),
    write = sync;
  pending = pending
    .then(() => write(snapshot))
    .then(() => {
      unsynced = false;
    })
    .catch(() => {
      unsynced = true;
      toast("Progress not synced. Reconnect and use Retry in Profile.");
    })
    .finally(updateSync);
}
function updateSync() {
  const message = $("#sync-warning");
  if (message) message.hidden = !unsynced;
}
window.addEventListener("online", () => {
  if (user && unsynced) save();
});
function theme() {
  const hour = new Date().getHours();
  const night =
    state.theme === "night" ||
    (state.theme === "auto" && (hour >= 19 || hour < 7));
  document.documentElement.classList.toggle("night", night);
  $("meta[name=theme-color]").content = night ? "#dfbd8c" : "#fcfbf6";
}
function go(hash) {
  if (location.hash === "#" + hash) render();
  else location.hash = hash;
}
function header() {
  const tabs = [
    ["home", "Home", "House"],
    ["shelf", "Bookshelf", "LibraryBig"],
    ["journey", "Journey", "Route"],
    ["profile", "Profile", "CircleUserRound"],
  ];
  const active = ["book", "gita"].includes(route) ? "shelf" : route;
  return `<header><div class="wrap line">${logo}<nav>${tabs.map(([id, label, ic]) => link(id, label, ic, active === id ? "selected" : "")).join("")}</nav>
 <div class="row tools">${link("journey", streak(), "Flame", "pill")}${symbol("reminders", "Reading reminders", "Bell")}${user ? link("profile", esc(user.email[0].toUpperCase()), "", "avatar") : btn("login", "Sign in", "", "outline")}</div></div></header>`;
}
function welcome() {
  return `<header class="first-header"><div class="wrap line">${logo}<div class="row">${btn("skip", "Bookshelf", "", "inline-browse")}${btn("login", "Sign in", "", "outline")}</div></div></header>
  <main class="welcome"><div class="scene">${landscape}<img src="/worm.svg" class="mascot" alt=""></div>
  <div class="intro"><div class="tag">24 languages · 11 with audio</div>
  <h1>A little reading,<br>every day.</h1>
  <p>Discover the Bhagavad Gita, Rigveda and Upanishads in short lessons you can read or listen to.</p>
  <div id="welcome-audio"></div>
  ${btn("begin", "Try a one-minute lesson", "BookOpen")}
  <a class="listen-gita" href="#gita"><img src="/gita.svg" alt=""><span><strong>Listen to the Bhagavad Gita</strong><small>Full Hindi audiobook · 1 hr 43 min</small></span>${icon("Play")}</a>
  <div class="first-footer"><small>Free · No sign-in needed</small><a href="/privacy">Privacy & data</a></div></div></main>`;
}
function welcomeAudio() {
  const target = $("#welcome-audio");
  target.innerHTML = `<button type="button" data-act="first-language" aria-haspopup="dialog">${icon("Languages")}<span><small>Lesson language</small><bdi lang="${bcp47(state.lang)}">${languages[state.lang]}</bdi>${state.lang === "en" ? "" : " · " + englishNames[state.lang]}</span>${icon("ChevronRight")}</button>${voices[state.lang] ? btn("intro", "Preview", "Volume2", "quiet") : "<small>Text only</small>"}`;
}
function chooseLanguage(first = false) {
  modal("Choose a language", '<div id="reader-languages"></div>');
  mountPicker($("#reader-languages"), {
    value: state.lang,
    onChange(code) {
      state.lang = code;
      save();
      if (first) {
        dialog.close();
        welcomeAudio();
        $("[data-act=first-language]").focus();
        return;
      }
      render();
      $(".tabs .selected").focus();
    },
  });
  $("#reader-languages input[type=search]").focus();
}
function home() {
  const b = current,
    l = b.lessons[idx],
    started = !!state.history[b.id],
    audioMode = listeningNow(b, state),
    chapter =
      state.history[b.id]?.mode === "chapter" && state.history[b.id].chapter;
  const day = (new Date().getDay() + 6) % 7;
  const name = user
    ? user.email
        .split("@")[0]
        .split(/[._+-]/)[0]
        .slice(0, 24)
    : "";
  return `<h1>${started ? "Welcome back" : "Welcome"}${name ? ", " + esc(name.charAt(0).toUpperCase() + name.slice(1)) : ""}</h1>
 <article class="hero">${landscape}<div><div class="tag">${icon(audioMode ? "Headphones" : "BookOpen")}${audioMode ? "Continue listening" : started ? "Continue learning" : "Start learning"}</div><h1>${esc(b.title)}</h1><p>${audioMode ? audioLabel(state.gita) : chapter ? `Chapter ${chapter} · Hindi` : esc(l.reference) + " · " + esc(l.title)}</p>${audioMode ? link("gita", "Resume audiobook", "Headphones") : chapter ? link("chapter/" + chapter, "Resume chapter", "BookOpen") : link(started ? lessonUrl(b, idx) : path(b), started ? "Resume lesson" : "Open book", "BookOpen")}</div></article>
 <div class="week card line"><div><h3>${streak()} day streak</h3><small>${state.days.includes(date()) ? "Daily goal complete" : "One lesson a day"}</small></div><div class="line days">${[
   ..."MTWTFSS",
 ]
   .map((v, i) => {
     const done = state.days.includes(date(i - day));
     return `<div><small>${v}</small><span class="dot ${done ? "done" : ""} ${i === day ? "today" : ""}">${done ? icon("Check") : ""}</span></div>`;
   })
   .join("")}</div></div>
 <div class="line section"><h2>On your shelf</h2>${link("shelf", "View all →", "", "")}</div>
 <div class="mini library-mini">${[b, ...all().filter((x) => x !== b)]
   .slice(0, 3)
   .map((x) => shelfCard(x, state, count, true))
   .join("")}</div>`;
}
function shelf() {
  const list =
    filter === "Curated" ? curated : filter === "My uploads" ? uploads : all();
  return `<div class="line"><h1>Bookshelf</h1>${btn("import", "Import", "Plus")}</div><div class="tabs">${["All books", "Curated", "My uploads"].map((t) => btn("filter:" + t, t, "", filter === t ? "selected" : "")).join("")}${symbol("search", "Search books", "Search")}</div><input id="search" type="search" aria-label="Find a book or author" placeholder="Find a book or author" hidden>
 <div class="grid library-grid">${list.map((b) => shelfCard(b, state, count)).join("")}</div><p id="empty" role="status" ${list.length ? "hidden" : ""}>${list.length ? "No matching books." : user ? "No uploads yet. Import your first book." : "Sign in to see your uploads."}</p>
 <p>${user ? "Private imports" : "Sign in to import your own books"} · EPUB, text PDF, TXT or Markdown</p>`;
}
function personalStats() {
  return {
    ...statsFor(
      state,
      uploads.map((b) => ({ id: b.id, total: b.lessons.length })),
    ),
    streak: streak(),
    chapters: state.chapters.length,
  };
}
function journey() {
  const stats = personalStats();
  return (
    `<div class="journey-totals"><h1>Your journey</h1>${btn("share-journey", "Share journey", "Share2")}</div>
     <div class="journey-totals card pad"><div class="row">${["minutes", "books", "lessons", "streak"].map((k) => `<div><strong>${stats[k]}</strong><small>${k === "streak" ? "day streak" : stats[k] === 1 ? k.slice(0, -1) : k}</small></div>`).join("")}</div>${btn("rankings", "Leaderboard ↓", "", "quiet")}</div>` +
    timeline(all(), state, count) +
    '<div id="community"></div>'
  );
}
function book() {
  const b = current,
    n = next(b),
    big = b.lessons.length > 12;
  const size = 30,
    total = b.lessons.length,
    completed = new Set(state.done);
  const requested = Number(location.hash.split("/")[2]);
  const page =
    Number.isInteger(requested) && requested >= 0 && requested * size < total
      ? requested
      : Math.floor(n / size);
  const first = page * size,
    end = Math.min(first + size, total);
  const pages =
    total > size
      ? `<div class="line pages">${page ? link(path(b) + "/" + (page - 1), "Earlier", "ChevronLeft", "quiet") : "<span></span>"}<small>${first + 1}–${end} of ${total}</small>${end < total ? link(path(b) + "/" + (page + 1), "Later", "ChevronRight", "quiet") : "<span></span>"}</div>`
      : "";
  const full = b.id === "gita";
  const preview = isPreview(b);
  const from = history.state?.from === "#journey" ? "journey" : "shelf";
  const top = `<div class="line book-top">${link(from, from === "journey" ? "Journey" : "Bookshelf", "ChevronLeft", "return-link")}<div class="row book-tools">${curated.includes(b) ? symbol("share-book", "Share book", "Share2") : ""}${btn("switch", "Switch book", "LibraryBig", "outline")}</div></div><div class="journey book-detail"><div><div class="summary">${cover(b)}<div><span class="format">${format(b)}</span><h2>${esc(b.title)}</h2>
  ${full ? `<p>18 chapters · 700 verse meanings<br>1 hr 43 min · Free to listen</p>${state.gita ? `${bar(state.gita.percent)}<small>${audioLabel(state.gita)}</small>` : ""}${link("gita", state.gita ? "Resume audiobook" : "Play audiobook", "Headphones")}<div>${link('chapter/'+(state.history.gita?.chapter||1),state.history.gita?.chapter?`Read chapter ${state.history.gita.chapter}`:'Start reading','BookOpen','quiet')}</div>` : `<p>${esc(b.subtitle)}</p>${big && n > 0 ? link(lessonUrl(b, n), `Continue at lesson ${n + 1}`, "BookOpen", "quiet") : ""}`}
  ${uploads.includes(b) ? btn("remove", "Delete book", "Trash2", "quiet") : ""}</div></div>`;
  if (full)
    return (
      top +
      `<details class="practice"><summary>Practice with five verses · ${count(b)}/5</summary><small>Compare meanings in 24 languages, answer a question and write a reflection.</small>${b.lessons.map((l, i) => link(lessonUrl(b, i), `${esc(l.title)} · ${esc(l.reference.split(" ").at(-1))}`, completed.has(lid(b, i)) ? "Check" : "BookOpen", "")).join("")}</details></div><div class="chapters" aria-live="polite">Loading chapters…</div></div>`
    );
  return (
    top +
    `</div><div class="book-actions"><h2>${preview ? "Preview lessons" : "Your lessons"}</h2><p>${preview ? "Five selected passages. The complete book is not available yet." : "Read your private book in short sections."}</p><small>${count(b)} of ${b.lessons.length} ${preview ? "preview " : ""}lessons complete</small>${bar(percent(b))}
 <div class="trail ${big ? "long" : ""}">${landscape}${pages}<div class="nodes">${b.lessons
   .slice(first, end)
   .map((l, offset) => {
     const i = first + offset,
       done = completed.has(lid(b, i));
     return `<a class="node ${i === n ? "next" : ""}" href="#${lessonUrl(b, i)}"><span class="dot ${done || i === n ? "done" : ""}">${icon(done ? "Check" : i === n ? "Headphones" : i === b.lessons.length - 1 ? "Star" : "BookOpen")}</span><span>${esc(l.title)}${i === n ? `<strong>${done ? "Review" : "Start"} →</strong>` : ""}</span></a>`;
   })
   .join(
     "",
   )}</div>${pages}${big ? "" : '<img class="buddy" src="/worm.svg" alt="">'}</div></div></div>`
  );
}
const lesson = () => current.lessons[idx];
const key = () => lid(current, idx);
const text = (l) => lesson()[l] || state.translations[key() + ":" + l];
function reader() {
  const l = lesson(),
    lang = state.lang,
    original = Object.keys(languages).find((id) => l[id]),
    marked = state.marks.includes(key());
  return `<header><div class="wrap line">${link(path(current), esc(current.title), "ChevronLeft", "back")}${bar(((idx + 1) * 100) / current.lessons.length)}<div class="row">${symbol("light", "Toggle Night Light", "LampDesk")}${symbol("mark", marked ? "Remove bookmark" : "Bookmark", "Bookmark")}${symbol("settings", "Voice and reading settings", "Settings2")}</div></div></header>
 <main class="reader"><div class="split"><article><div class="tag">${esc(l.reference)}</div><h1>${esc(l.title)}</h1>${l.sanskrit && lang !== "sa" ? `<p class="source" lang="sa">${esc(l.sanskrit)}</p>` : ""}
 <div class="tabs language-tabs">${quickLanguages()
   .map((id) =>
     btn("lang:" + id, languages[id], "", lang === id ? "selected" : ""),
   )
   .join("")}${symbol("languages", "All languages", "Languages")}</div>
  ${text(lang) ? `<div dir="auto" class="passage" lang="${bcp47(lang)}">${esc(text(lang))}</div>` : `<small>Original · ${languages[original]}</small><div dir="auto" class="passage" lang="${bcp47(original)}">${esc(l[original])}</div><p>${btn("translate", "Translate to " + languages[lang], "Languages")}</p>`}
 ${btn("compare", "Compare meanings", "Languages", "compare")}${l.sanskrit ? '<a class="sources" href="/sources.txt" target="_blank">Study renderings · Sources ↗</a>' : ""}</article>
 <aside class="card player">${landscape}<div class="pad">${voice(lang) && text(lang) ? `<div class="line"><b>${esc(voice(lang).name)}</b>${btn("settings", "Change", "", "quiet")}</div><input aria-label="Audio position" id="seek" type="range" min="0" max="100" value="0" disabled><div class="line"><small id="elapsed">0:00</small><small id="length">–:––</small></div><div class="line controls">${btn("speed", "1×", "", "")}${symbol("rewind", "Back 10 seconds", "RotateCcw")}${btn("listen", "", "Play")}${symbol("forward", "Forward 10 seconds", "RotateCw")}${symbol("mute", "Mute audio", "Volume2")}</div><small>${bundled(lang) ? "Included narration · No credits needed" : user?.hasKey ? "New audio uses Sarvam credits." : "Connect Sarvam in Profile for this voice."}</small>` : `<p>${!voice(lang) ? `${englishNames[lang]} is available for reading only. Select an audio language to listen.` : "Translate this passage first to listen."}</p>`}</div></aside></div>
 <div class="line bottom"><small>${idx + 1} of ${current.lessons.length} lessons</small>${btn("continue", l.question ? "Continue →" : "Finish lesson")}</div></main>`;
}
function profile() {
  return `<div class="line"><h1>Profile</h1>${user ? btn("logout", "Sign out", "", "outline") : btn("login", "Sign in")}</div><p>${user ? esc(user.email) : "Sign in to sync progress, import books and connect Sarvam."}</p>
 <div class="settings"><section class="card pad"><h2>Reading</h2><label>Preferred language<select id="language">${choices(languageLabels, state.lang)}</select></label><label>Appearance<select id="theme">${choices({ day: "Daylight", night: "Night Light", auto: "Auto · 7 pm to 7 am" }, state.theme)}</select></label>${btn("marks", "Bookmarks · " + state.marks.length, "Bookmark", "outline")}${install ? btn("install", "Install Bookworm", "Download", "outline") : ""}</section>
 <section class="card pad" id="sarvam"><h2>Sarvam & voices</h2>${user ? `<form id="keyform"><label>${user.hasKey ? "Key saved · Replace your key" : "Sarvam API key"}<input name="key" autocomplete="off" type="password" required placeholder="Paste API key"></label><div class="row"><button class="primary">Save key</button>${user.hasKey ? btn("disconnect", "Remove key", "", "quiet") : '<a href="https://indus.sarvam.ai/key-management" target="_blank" rel="noreferrer">Get a key ↗</a>'}</div></form>` : btn("login", "Sign in to connect", "", "outline")}
 <p>Default starter narration is included. Other voices and private books use your Sarvam credits. Keys are encrypted on the server.</p>
 <div id="narrators">${narrators()}</div>
 <small>Voice changes apply on your next playback.</small></section>
  <section id="notifications" class="card pad">${user ? "" : btn("login", "Sign in for reminders", "Bell", "outline")}</section></div>
  <div class="data-tools card pad"><h2>Privacy & data</h2><p>${user ? "Your books and progress are private to your account." : "Guest progress and reflections are kept in this browser."}</p><a class="quiet" href="/privacy">How Bookworm uses your data →</a>${user ? "" : btn("clear-guest", "Clear guest progress", "Trash2", "quiet")}</div>`;
}
function narrators() {
  const options = Object.keys(voices);
  const visible = [...new Set([state.lang, "hi", "en"])].filter(
    (l) => voices[l],
  );
  const control = (l) =>
    `<label>${englishNames[l]} narrator<select id="voice-${l}">${choices(Object.fromEntries(voices[l].map((v, i) => [v.id, v.name + (i ? "" : " · Default")])), voice(l).id)}</select></label>${btn("preview:" + l, "Preview voice", "Play", "quiet")}`;
  return `${!voice(state.lang) ? `<p>${englishNames[state.lang]} is text only.</p>` : ""}${visible.map(control).join("")}<details><summary>More narration languages</summary>${options
    .filter((l) => !visible.includes(l))
    .map(control)
    .join("")}</details>`;
}
let closeAudiobook,
  readingSince,
  readingTimer,
  activeUntil = 0,
  chapterNumber;
function beginReading() {
  if (document.hidden || readingSince !== undefined) return;
  readingSince = performance.now();
  activeUntil = readingSince + 90000;
  readingTimer = setInterval(flushReading, 30000);
}
function flushReading() {
  if (readingSince === undefined) return;
  const now = performance.now();
  const seconds = Math.floor(
    (Math.min(now, activeUntil) - readingSince) / 1000,
  );
  readingSince = now;
  if (seconds > 0) {
    state.readingSeconds += Math.min(seconds, 90);
    save();
  }
}
for (const event of ["scroll", "keydown", "pointerdown"])
  window.addEventListener(
    event,
    () => {
      if (readingSince === undefined) return;
      if (performance.now() > activeUntil) flushReading();
      activeUntil = performance.now() + 90000;
    },
    { passive: true },
  );
function stopReading() {
  flushReading();
  clearInterval(readingTimer);
  readingSince = undefined;
}
window.addEventListener("pagehide", stopReading);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) stopReading();
  else if (checkedReader() && readingSince === undefined) beginReading();
});
function checkedReader() {
  return $(".reader .passage,.chapter-reader article");
}
function render(autoplay = false) {
  stopReading();
  closeAudiobook?.();
  closeAudiobook = undefined;
  if (noteTimer) save();
  stopAudio();
  dialog.close();
  $("#toast").textContent = "";
  theme();
  const [page, id, num] = location.hash.slice(1).split("/");
  rate = 1;
  route = page || (!state.welcomed && !user ? "welcome" : "home");
  if (route === "journey" && id) {
    history.replaceState(
      history.state,
      "",
      location.hash.replace("#journey/", "#book/"),
    );
    route = "book";
  }
  const latest = recent(all(), state);
  const resumeChapter =
    route === "resume" &&
    state.history.gita?.mode === "chapter" &&
    latest?.id === "gita";
  if (route === "chapter" || resumeChapter) {
    route = "chapter";
    chapterNumber = resumeChapter ? state.history.gita.chapter : Number(id);
    if (
      !Number.isInteger(chapterNumber) ||
      chapterNumber < 1 ||
      chapterNumber > 18
    )
      return go("book/gita");
    document.title = `Chapter ${chapterNumber} · Bhagavad Gita · Bookworm`;
    app.innerHTML = '<main class="chapter-reader">Opening chapter…</main>';
    const root = $(".chapter-reader");
    showChapters(root, state, chapterNumber).then((loaded) => {
      if (!loaded || !root.isConnected) return;
      recordVisit(state, "gita", "chapter", chapterNumber);
      state.welcomed = true;
      save();
      beginReading();
    });
    window.scrollTo(0, 0);
    return;
  }
  if (route === "resume" && latest && listeningNow(latest, state))
    route = "gita";
  if (route === "gita") {
    document.title = "Bhagavad Gita · Hindi audiobook · Bookworm";
    app.innerHTML = header() + "<main></main>";
    const owner = state;
    closeAudiobook = mountAudiobook($("main"), {
      autoplay: autoplay === true,
      startChapter: Number.isInteger(+id) && +id >= 1 && +id <= 18 ? +id : null,
      progress: state.gita,
      saveProgress(progress) {
        if (owner !== state) return;
        if (id && location.hash.startsWith("#gita/"))
          history.replaceState(history.state, "", "#gita");
        state.gita = progress;
        recordVisit(state, "gita", "audio");
        state.welcomed = true;
        save();
      },
    });
    window.scrollTo(0, 0);
    return;
  }
  const requested = id
    ? decodeURIComponentSafe(id)
    : latest?.id || state.last?.book;
  current = find(requested);
  document.title =
    ({
      shelf: "Bookshelf",
      home: "Home",
      book: current?.title,
      journey: "Your journey",
      profile: "Profile",
      read: current?.title,
      resume: current?.title,
    }[route] || "Read and listen in your language") + " · Bookworm";
  if (
    !current &&
    ((id && ["read", "book"].includes(route)) ||
      (route === "resume" && requested))
  ) {
    app.innerHTML =
      header() +
      `<main><h1>Book unavailable</h1><p>${user ? "This book may have been removed. Check your connection and try again." : "Sign in to access your personal books, or pick a new book."}</p>${link("shelf", "Go to bookshelf")}</main>`;
    return;
  }
  current ||= curated[0];
  idx = readingIndex(current, state);
  if (route === "read") {
    idx = Number(num);
    if (!id || !/^\d+$/.test(num) || !current.lessons[idx]) {
      app.innerHTML =
        header() +
        `<main><h1>Lesson unavailable</h1><p>Choose a lesson from the book page.</p>${link(path(current), "View lessons")}</main>`;
      return;
    }
  }
  if (!Number.isInteger(idx) || !current.lessons[idx]) idx = 0;
  if (route === "resume") route = "read";
  if (route === "read") {
    if (
      uploads.includes(current) &&
      !Object.keys(languages).some((l) => lesson()[l])
    ) {
      const book = current;
      app.innerHTML = '<main role="status">Opening your book…</main>';
      api("books/" + book.id)
        .then((data) => {
          book.lessons = data.lessons;
          if (current === book && route === "read") render();
        })
        .catch(() => {
          if (current === book && route === "read")
            app.innerHTML = `<main><p>This book could not load. Check your connection.</p>${link("shelf", "Back to bookshelf")}</main>`;
        });
      return;
    }
    if (
      state.last?.book !== current.id ||
      state.last.index !== idx ||
      latest !== current ||
      state.history[current.id]?.mode !== "read"
    ) {
      state.last = { book: current.id, index: idx };
      recordVisit(state, current.id, "read", idx);
      state.welcomed = true;
      save();
    }
    app.innerHTML = reader();
    beginReading();
    const tools = document.createElement("div");
    $(".reader article").append(tools);
    const entry = key();
    mountLearning(tools, {
      lang: state.lang,
      text: text(state.lang),
      hasKey: user?.hasKey,
      openSettings: () => act({ dataset: { act: "settings" } }),
      getNote: () => state.notes[entry],
      saveNote(value) {
        const notes = { ...state.notes, [entry]: value };
        if (new Blob([JSON.stringify(notes)]).size > 400000)
          throw new Error("Reflection limit reached");
        if (!value) delete notes[entry];
        state.notes = notes;
        clearTimeout(noteTimer);
        if (user) noteTimer = setTimeout(save, 600);
        else save();
      },
    });
    const play = $("[data-act=listen]");
    if (play) play.ariaLabel = "Play narration";
  } else if (route === "welcome" && !user) {
    app.innerHTML = welcome();
    welcomeAudio();
  } else {
    const view = { shelf, journey, profile, home, book };
    if (!Object.hasOwn(view, route)) route = "home";
    app.innerHTML = header() + `<main>${view[route]()}</main>`;
    if (route === "book" && current.id === "gita")
      showChapters($(".chapters"), state);
    if (route === "journey") {
      const root = $("#community");
      pending.then(() => {
        if (root.isConnected)
          mountLeaderboard(root, {
            signedIn: !!user,
            login: () => {
              afterLogin = "rankings";
              login();
            },
            stats: personalStats(),
          });
      });
    }
    if (route === "profile" && user)
      Promise.resolve(mountReminders($("#notifications"))).catch((e) =>
        toast(e.message),
      );
  }
  if (route === "profile" && user) {
    const identity = document.createElement("div");
    $(".settings").before(identity);
    mountGoogle(identity);
    $(".settings").insertAdjacentHTML(
      "beforebegin",
      `<div id="sync-warning" role="status" hidden>Progress not synced. ${btn("retry-sync", "Retry", "", "quiet")}</div>`,
    );
    updateSync();
  }
  if (shelfError && ["home", "shelf", "profile", "journey"].includes(route))
    $("main").insertAdjacentHTML(
      "afterbegin",
      `<p role="alert">${esc(shelfError)} ${btn("reload-books", "Try again", "", "quiet")}</p>`,
    );
  if (storageWarning) {
    toast(storageWarning);
    storageWarning = "";
  }
  window.scrollTo(0, 0);
}
function decodeURIComponentSafe(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return "";
  }
}
function login(register = false) {
  const email = $("#auth [name=email]")?.value || "";
  modal(
    afterLogin === "import" ? "Sign in to import" : "Your Bookworm account",
    `<div class="signin-tabs"><button type="button" data-act="login" aria-pressed="${!register}">Sign in</button><button type="button" data-act="register" aria-pressed="${register}">Create account</button></div><form id="auth" data-mode="${register ? "register" : "login"}"><label>Email<input name="email" type="email" autocomplete="email" required></label><label>Password<input name="password" type="password" minlength="8" autocomplete="${register ? "new" : "current"}-password" placeholder="At least 8 characters" required></label><button class="primary">${register ? "Create account" : "Sign in"}</button><small>Sync your books and progress across devices. Free listening stays available as a guest.</small></form>`,
  );
  $("#auth [name=email]").value = email;
  $("#auth small").insertAdjacentHTML(
    "beforeend",
    ' <a class="privacy-link" href="/privacy" target="_blank" rel="noopener">Privacy & data ↗</a>',
  );
  mountGoogle($("#auth"), signedIn);
}
function error(e) {
  if (e.name === "AbortError") return;
  if (!dialog.open) return toast(e.message);
  if (!dialog.querySelector("[role=alert]"))
    dialog.insertAdjacentHTML("beforeend", '<p role="alert"></p>');
  dialog.querySelector("[role=alert]").textContent = e.message;
}
let audio,
  controller,
  source,
  rate = 1,
  previewButton;
const clock = (n) =>
  `${Math.floor(n / 60)}:${String(Math.floor(n % 60)).padStart(2, "0")}`;
function playing(on) {
  const b = previewButton || $("[data-act=listen]");
  if (!b) return;
  b.innerHTML =
    icon(on ? "Pause" : "Play") +
    (previewButton
      ? on
        ? "Stop preview"
        : previewButton.dataset.act === "intro"
          ? "Preview"
          : "Preview voice"
      : "");
  b.ariaLabel = previewButton ? b.textContent : on ? "Pause" : "Play narration";
  b.title = b.ariaLabel;
}
function stopAudio() {
  controller?.abort();
  controller = null;
  if (audio) {
    audio.pause();
    audio.src = "";
    audio = null;
    URL.revokeObjectURL(source);
  }
  playing(false);
  previewButton = null;
  const seek = $("#seek");
  if (seek) {
    seek.disabled = true;
    seek.value = 0;
    $("#elapsed").textContent = "0:00";
    $("#length").textContent = "–:––";
  }
}
async function listen(lang, button) {
  const included = button?.dataset.act === "intro" || bundled(lang, !!button);
  if (!included && !user?.hasKey) {
    modal(
      "Connect Sarvam",
      `<p>Save your Sarvam key and choose a narrator in Profile. New audio uses your Sarvam credits.</p>${user ? btn("settings", "Open voice settings") : btn("login", "Sign in")}`,
    );
    return;
  }
  if (!button && audio) {
    if (audio.paused) await audio.play();
    else audio.pause();
    return;
  }
  const stopping = controller && previewButton === button;
  stopAudio();
  if (stopping) return;
  previewButton = button;
  const sample = curated[0].lessons[0][lang];
  const spoken = button ? sample : text(lang);
  if (!spoken || !voice(lang)) return;
  const abort = new AbortController();
  controller = abort;
  const b = button || $("[data-act=listen]");
  b.textContent = button ? "Cancel preview" : "…";
  b.title = b.ariaLabel = button
    ? "Cancel preview"
    : "Cancel loading narration";
  try {
    const parts = [];
    let rest = included ? "" : spoken;
    if (included) {
      const file = button ? "welcome" : current.id + "-" + idx;
      const response = await fetch(`/intro/${file}-${lang}.mp3`, {
        signal: abort.signal,
      });
      if (
        !response.ok ||
        !response.headers.get("content-type")?.includes("audio")
      )
        throw Error("Narration could not load. Reconnect and try again.");
      parts.push(await response.blob());
    }
    while (rest) {
      let end = Math.min(rest.length, 2500);
      if (end < rest.length) {
        const space = rest.lastIndexOf(" ", end);
        if (space > 1000) end = space;
        else if (/[\uD800-\uDBFF]/.test(rest[end - 1])) end--;
      }
      parts.push(
        await api(
          "speech",
          { lang, voice: voice(lang).id, text: rest.slice(0, end) },
          "POST",
          abort.signal,
        ),
      );
      rest = rest.slice(end).trimStart();
    }
    const blob =
      parts.length === 1 ? parts[0] : new Blob(parts, { type: "audio/mpeg" });
    if (abort.signal.aborted) return;
    source = URL.createObjectURL(blob);
    const player = (audio = new Audio(source));
    player.playbackRate = button ? 1 : rate;
    player.muted = !button && $("[data-act=mute]").ariaPressed === "true";
    player.onplay = () => {
      if (player === audio) playing(true);
    };
    player.onpause = () => {
      if (player === audio) playing(false);
    };
    player.ontimeupdate = player.onloadedmetadata = () => {
      if (
        player !== audio ||
        button ||
        !Number.isFinite(player.duration) ||
        !$("#seek")
      )
        return;
      $("#seek").disabled = false;
      $("#seek").value = (100 * player.currentTime) / player.duration;
      $("#elapsed").textContent = clock(player.currentTime);
      $("#length").textContent = clock(player.duration);
    };
    player.onended = () => {
      if (player === audio && button) stopAudio();
    };
    await player.play();
  } catch (e) {
    if (e.name === "AbortError" && audio?.paused) return;
    if (!abort.signal.aborted) {
      stopAudio();
      throw e;
    }
  }
}
function finish() {
  const fresh = !state.done.includes(key());
  if (fresh) state.done.push(key());
  if (!state.days.includes(date())) state.days.push(date());
  state.activity = [
    ...state.activity,
    { day: date(), hour: new Date().getHours() },
  ].slice(-90);
  const complete = count(current) === current.lessons.length;
  const following =
    idx + 1 < current.lessons.length &&
    !state.done.includes(lid(current, idx + 1))
      ? idx + 1
      : next(current);
  state.last = { book: current.id, index: following };
  recordVisit(state, current.id, "read", following);
  save();
  modal(
    "Lesson complete",
    `<div class="reward"><img src="/worm.svg" alt=""><h3>${fresh ? "+10 XP · " : ""}${streak()} day streak</h3><p>${state.done.length * 10} XP earned so far</p>${bar(percent(current))}</div>${complete ? link("journey", "View journey") : link(lessonUrl(current, following), "Next lesson →")}${user ? link("home", "Back home", "", "quiet") : btn("register", "Save progress with an account", "", "quiet")}`,
  );
}
function compare() {
  modal(
    "Compare meanings",
    [
      ...new Set([
        state.lang,
        ...quickLanguages(),
        ...Object.keys(languages).filter((l) => text(l)),
      ]),
    ]
      .filter((l) => text(l))
      .slice(0, 3)
      .map((l) => [l, languageLabels[l]])
      .map(
        ([l, name]) =>
          `<h3>${name}</h3><p dir="auto" lang="${bcp47(l)}">${esc(text(l))}</p>`,
      )
      .join(""),
  );
}
let afterLogin;
function importBook() {
  if (!user) {
    afterLogin = "import";
    return login();
  }
  modal(
    "Import a book",
    `<p>Your files and extracted text are private. Store up to 20 books, each up to 10 MB, 500,000 characters and 3,000 lessons. No scans or protected books.</p><form id="upload"><label>Choose EPUB, PDF, TXT or MD<input type="file" name="file" accept=".epub,.pdf,.txt,.md" required></label><label>Book language<select name="lang">${choices(languageLabels, state.lang)}</select></label><button class="primary">Add to bookshelf</button></form>`,
  );
  $("#upload input").onchange = () =>
    dialog.querySelector("[role=alert]")?.remove();
}
async function loadBooks() {
  uploads = [];
  shelfError = "";
  if (user)
    try {
      uploads = (await api("books")).books;
    } catch {
      shelfError = "Your private shelf could not load.";
    }
}
async function signedIn(profile) {
  const destination = afterLogin;
  afterLogin = null;
  user = profile;
  sync = progressSync(user, api);
  state = {
    ...(user.state ? readProgress(user.state) : state),
    welcomed: true,
  };
  if (!user.state) {
    save();
    await pending;
    if (!unsynced)
      try {
        localStorage.removeItem("guest");
      } catch {}
  }
  await loadBooks();
  dialog.close();
  if (destination === "rankings") {
    render();
    $("#community").scrollIntoView();
    return;
  }
  if (destination === "import") {
    render();
    return importBook();
  }
  if (destination === "progress" || route === "welcome") return go("home");
  if (route === "read" && !state.history[current.id]) return go(path(current));
  render();
}
document.addEventListener("submit", async (e) => {
  const form = e.target;
  if (!["upload", "auth", "keyform"].includes(form.id)) return;
  e.preventDefault();
  const data = new FormData(form),
    submit = form.querySelector("button"),
    label = submit.innerHTML;
  submit.disabled = true;
  submit.textContent = "Working…";
  try {
    if (form.id === "auth") {
      await signedIn(await api(form.dataset.mode, Object.fromEntries(data)));
    } else if (form.id === "keyform") {
      const key = data.get("key").trim();
      if (!key) throw Error("Enter a key.");
      const owner = user;
      owner.hasKey = (await api("key", { key }, "PUT")).hasKey;
      if (owner !== user || !form.isConnected) return;
      render();
      $("#sarvam").scrollIntoView();
      toast("Key saved. Preview a voice to check it.");
    } else {
      const { extract } = await import("./import.js");
      const book = await extract(data.get("file"), data.get("lang"));
      if (!form.isConnected || !dialog.open) return;
      const owner = user;
      data.set("book", JSON.stringify(book));
      const added = (await api("books", data)).book;
      if (owner !== user) return;
      uploads.push(added);
      filter = "All books";
      if (!form.isConnected || !dialog.open) {
        toast("Book added to your shelf.");
        return;
      }
      dialog.close();
      go(path(added));
    }
  } catch (e) {
    error(e);
  } finally {
    submit.disabled = false;
    submit.innerHTML = label;
  }
});
document.addEventListener("change", (e) => {
  const el = e.target,
    v = el.value;
  if (el.id === "language") {
    stopAudio();
    state.lang = v;
    $("#narrators").innerHTML = narrators();
  } else if (el.id === "theme") {
    state.theme = v;
    theme();
  } else if (el.id.startsWith("voice-")) {
    stopAudio();
    state.voices[el.id.slice(6)] = v;
    toast("Narrator selected");
  } else return;
  save();
});
document.addEventListener("input", (e) => {
  if (e.target.id === "seek" && audio)
    audio.currentTime = (audio.duration * e.target.value) / 100;
  if (e.target.id === "search") {
    const cards = [...document.querySelectorAll("[data-title]")];
    const query = e.target.value.trim().normalize().toLowerCase();
    for (const card of cards)
      card.hidden = ![card.dataset.title, card.dataset.subtitle].some((text) =>
        text.normalize().toLowerCase().includes(query),
      );
    $("#empty").hidden = cards.some((c) => !c.hidden);
  }
});
async function act(button) {
  const [action, arg] = button.dataset.act.split(":");
  switch (action) {
    case "share-journey":
      return shareJourney(personalStats());
    case "rankings":
      return $("#community").scrollIntoView();
    case "read-chapter": {
      if (route !== "chapter" || state.chapters.includes(chapterNumber)) return;
      state.chapters.push(chapterNumber);
      if (!state.days.includes(date())) state.days.push(date());
      state.activity = [
        ...state.activity,
        { day: date(), hour: new Date().getHours() },
      ].slice(-90);
      save();
      button.disabled = true;
      button.textContent = "Chapter read ✓";
      toast(`${state.chapters.length} of 18 chapters read`);
      return;
    }
    case "intro":
      return listen(state.lang, button);
    case "first-language":
      stopAudio();
      return chooseLanguage(true);
    case "clear-guest":
      if (
        !user &&
        confirm(
          "Clear your guest reading history, notes, bookmarks and preferences from this browser? This cannot be undone.",
        )
      ) {
        localStorage.removeItem("guest");
        state = readProgress();
        return go("welcome");
      }
      return;
    case "reload":
      return location.reload();
    case "languages":
      return chooseLanguage();
    case "close":
      return dialog.close();
    case "begin":
    case "skip":
      state.welcomed = true;
      save();
      return go(action === "skip" ? "shelf" : "read/gita/0");
    case "login":
    case "register":
      if (!$("#auth"))
        afterLogin =
          button.closest("dialog") && $(".reward") ? "progress" : null;
      return login(action === "register");
    case "logout":
      if (noteTimer) save();
      await pending;
      if (
        unsynced &&
        !confirm("Changes have not synced. Sign out and discard those changes?")
      )
        return;
      await api("logout", {});
      user = null;
      sync = null;
      unsynced = false;
      shelfError = "";
      filter = "All books";
      uploads = [];
      state = local();
      return go("welcome");
    case "reload-books":
      await loadBooks();
      return render();
    case "retry-sync":
      save();
      await pending;
      if (!unsynced) toast("Progress synced.");
      return;
    case "settings":
    case "reminders":
      history.pushState(null, "", "#profile");
      render();
      return $(
        action === "settings" ? "#sarvam" : "#notifications",
      ).scrollIntoView();
    case "disconnect":
      if (confirm("Remove your saved Sarvam key?")) {
        await api("key", { key: "" }, "PUT");
        user.hasKey = false;
        render();
      }
      return;
    case "filter": {
      const search = $("#search");
      filter = arg;
      render();
      if (!search.hidden) {
        $("#search").replaceWith(search);
        search.dispatchEvent(new Event("input", { bubbles: true }));
      }
      $(".tabs .selected").focus();
      return;
    }
    case "search": {
      const search = $("#search");
      search.hidden = !search.hidden;
      if (!search.hidden) return search.focus();
      search.value = "";
      return search.dispatchEvent(new Event("input", { bubbles: true }));
    }
    case "import":
      return importBook();
    case "share-book": {
      if (!curated.includes(current)) return;
      const url = new URL("/#" + path(current), location.origin).href;
      if (navigator.share) {
        try {
          await navigator.share({ title: current.title + " · Bookworm", url });
          return;
        } catch (e) {
          if (e.name === "AbortError") return;
        }
      }
      try {
        await navigator.clipboard.writeText(url);
        toast("Book link copied");
      } catch {
        modal(
          "Share book",
          `<label>Copy this public link<input type="text" readonly value="${esc(url)}"></label>`,
        );
        $("dialog input").select();
      }
      return;
    }
    case "switch":
      return modal(
        "Choose a book",
        all()
          .map((b) =>
            link(
              path(b),
              esc(b.title) + (b === current ? " · Current" : ""),
              b === current ? "Check" : "BookOpen",
              "quiet",
            ),
          )
          .join(""),
      );
    case "remove":
      if (confirm("Delete this book and its progress?")) {
        const removed = current,
          owner = state;
        button.disabled = true;
        button.textContent = "Deleting…";
        try {
          await api(
            "books/" + encodeURIComponent(removed.id),
            undefined,
            "DELETE",
          );
        } finally {
          button.disabled = false;
          button.textContent = "Delete book";
        }
        if (owner !== state) return;
        uploads = uploads.filter((b) => b !== removed);
        for (const k of ["marks", "done"])
          state[k] = state[k].filter((x) => !x.startsWith(removed.id + ":"));
        for (const k in state.translations)
          if (k.startsWith(removed.id + ":")) delete state.translations[k];
        for (const k in state.notes)
          if (k.startsWith(removed.id + ":")) delete state.notes[k];
        if (state.last?.book === removed.id) delete state.last;
        delete state.history[removed.id];
        save();
        if (route === "book" && current === removed) go("shelf");
        else if (["home", "journey", "shelf"].includes(route)) render();
      }
      return;
    case "light":
      state.theme = document.documentElement.classList.contains("night")
        ? "day"
        : "night";
      theme();
      return save();
    case "mark": {
      const marked = state.marks.includes(key());
      state.marks = marked
        ? state.marks.filter((x) => x !== key())
        : [...state.marks, key()];
      save();
      button.ariaLabel = button.title = marked ? "Bookmark" : "Remove bookmark";
      return toast(marked ? "Bookmark removed" : "Bookmark saved");
    }
    case "marks":
      return modal(
        "Bookmarks",
        state.marks
          .map((x) => {
            const [id, n] = x.split(":"),
              b = all().find((b) => b.id === id);
            return b?.lessons[n]
              ? link(
                  lessonUrl(b, n),
                  esc(b.title + " · " + b.lessons[n].title),
                  "Bookmark",
                  "quiet",
                )
              : "";
          })
          .join("") || "<p>Bookmark a passage while you read.</p>",
      );
    case "lang":
      state.lang = arg;
      save();
      render();
      return $(".tabs .selected").focus();
    case "translate": {
      if (!user?.hasKey) return act({ dataset: { act: "settings" } });
      if (
        !confirm(
          "Send this passage to Sarvam for an AI translation using your credits?",
        )
      )
        return;
      const target = state,
        slot = key() + ":" + state.lang,
        l = lesson();
      button.disabled = true;
      button.textContent = "Translating…";
      try {
        const from = Object.keys(languages).find((id) => l[id]);
        const direct = from !== "hr" && state.lang !== "hr";
        const result = await api(direct ? "direct-translate" : "translate", {
          text: l[from],
          lang: state.lang,
          from,
        });
        if (target === state) {
          state.translations[slot] = result.text;
          save();
          if (button.isConnected) render();
        }
      } finally {
        button.disabled = false;
        button.textContent = "Translate";
      }
      return;
    }
    case "compare":
      return compare();
    case "listen":
      return listen(state.lang);
    case "preview":
      return listen(arg, button);
    case "rewind":
    case "forward":
      if (audio && Number.isFinite(audio.duration))
        audio.currentTime = Math.max(
          0,
          Math.min(
            audio.duration,
            audio.currentTime + (action === "forward" ? 10 : -10),
          ),
        );
      return;
    case "mute": {
      const muted = button.ariaPressed !== "true";
      button.ariaPressed = String(muted);
      button.ariaLabel = button.title = muted ? "Unmute audio" : "Mute audio";
      button.style.opacity = muted ? 0.45 : 1;
      if (audio) audio.muted = muted;
      return;
    }
    case "speed":
      rate = rate === 1 ? 1.25 : rate === 1.25 ? 1.5 : rate === 1.5 ? 0.75 : 1;
      if (audio) audio.playbackRate = rate;
      button.textContent = rate + "×";
      return;
    case "continue": {
      stopAudio();
      const quizLang = lesson().quiz?.[state.lang] ? state.lang : "en";
      const l = { ...lesson(), ...lesson().quiz?.[quizLang] };
      if (!l.question) return finish();
      modal(
        { hi: "छोटा सवाल", hr: "एक सवाल", en: "Quick check" }[quizLang] ||
          "Quick check",
        `<p lang="${bcp47(quizLang)}">${esc(l.question)}</p>${l.choices.map((c, i) => btn("answer:" + i, esc(c), "", "choice")).join("")}`,
      );
      const slot = document.createElement("div");
      dialog.append(slot);
      return mountAnswer(slot, {
        lesson: l,
        lang: state.lang,
        hasKey: user?.hasKey,
        finish,
      });
    }
    case "answer":
      if (Number(arg) === lesson().answer) return finish();
      if ($(".learn-feedback") && !$(".learning textarea[readonly]"))
        $(".learn-feedback").textContent = "";
      button.disabled = true;
      return error(
        Error(
          {
            hi: "दूसरा उत्तर चुनें।",
            hr: "दूसरा जवाब चुनो।",
            en: "Try another answer.",
          }[state.lang] || "Try another answer.",
        ),
      );
    case "install":
      await install.prompt();
      install = null;
      return render();
  }
}
document.addEventListener("click", (e) => {
  const anchor = e.target.closest('a[href^="#"]');
  if (
    anchor &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.shiftKey &&
    !e.altKey &&
    !e.defaultPrevented &&
    e.button === 0
  ) {
    e.preventDefault();
    if (dialog.open) dialog.close();
    const target = anchor.hash;
    if (anchor.matches(".back,.ab-back,.return-link")) {
      if (
        history.state?.from === target ||
        history.state?.from?.startsWith(target + "/")
      )
        return history.back();
      history.replaceState(null, "", target);
    } else if (target !== location.hash) {
      if (route === "read" && target.startsWith("#read/"))
        history.replaceState(history.state, "", target);
      else history.pushState({ from: location.hash }, "", target);
    }
    return render(target === "#gita" || target.startsWith("#gita/"));
  }
  const button = e.target.closest("[data-act]");
  if (button) act(button).catch(error);
});
window.addEventListener("beforeinstallprompt", (e) => {
  install = e;
  if (route === "profile" && !$("[data-act=install]"))
    $(".settings section")?.insertAdjacentHTML(
      "beforeend",
      btn("install", "Install Bookworm", "Download", "outline"),
    );
});
window.addEventListener("appinstalled", () => {
  install = null;
  $("[data-act=install]")?.remove();
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden && noteTimer) save();
});
async function start() {
  registerUpdates();
  const catalog = fetch("/books.json").then((r) => {
    if (!r.ok) throw Error("Catalog unavailable");
    return r.json();
  });
  const account = api(
    "me",
    undefined,
    "GET",
    AbortSignal.timeout?.(8000),
  ).catch((e) => {
    if (e.status !== 401)
      storageWarning = "Using guest mode. Account sync is unavailable.";
    return null;
  });
  [curated, user] = await Promise.all([catalog, account]);
  if (!curated?.length) throw Error("Catalog unavailable");
  if (user) {
    sync = progressSync(user, api);
    state = { ...readProgress(user.state), welcomed: true };
    await loadBooks();
  }
  window.addEventListener("hashchange", render);
  setInterval(() => {
    if (state.theme === "auto") theme();
  }, 60000);
  render();
}
start().catch(() => {
  app.innerHTML = `<main class="boot"><img src="/worm.svg" width="66" alt=""><h1>We couldn’t open your bookshelf</h1><p>Check your connection and try again. Your saved progress hasn’t been cleared.</p>${btn("reload", "Try again", "RotateCcw")}</main>`;
});
