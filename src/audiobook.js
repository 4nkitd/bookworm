import { esc, icon, authenticatedFetch } from "./ui.js";
import "./audiobook.css";
import { coverage } from "./listening.js";

function clock(seconds) {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
}

function prepare(chapter) {
  let duration = 0;
  for (const track of chapter.tracks) {
    if (
      !/^\/(?![\/\\])/.test(track.src) ||
      !(track.duration > 0) ||
      !Number.isFinite(track.duration)
    )
      throw new Error("Invalid audio track");
    track.offset = duration;
    duration += track.duration;
  }
  if (!duration) throw new Error("Empty chapter");
  return { ...chapter, duration };
}

const ms = (seconds) => Math.round(seconds * 1000);

export function mountAudiobook(
  element,
  { progress, saveProgress, autoplay, startChapter },
) {
  const controller = new AbortController();
  const { signal } = controller;
  const audio = new Audio();
  audio.preload = "metadata";
  const root = document.createElement("section");
  root.className = "ab-book";
  element.replaceChildren(root);
  const find = (selector) => root.querySelector(selector);
  let chapters, chapter, track, pending, lastSaved;
  let playing = false;
  let finished = false;
  let scrubbing = false;
  let attempt = 0;
  let objectUrl, loading;
  let listened = {},
    percent = 0;
  let started = false;
  let trackStarted = false;

  function showCoverage() {
    let total = 0,
      heard = 0;
    for (const item of chapters) {
      total += ms(item.duration);
      const ranges = listened[item.number] || [];
      for (let i = 0; i < ranges.length; i += 2)
        heard += ranges[i + 1] - ranges[i];
    }
    percent = Math.floor((100 * heard) / total);
    find(".ab-listened").textContent = `${percent}% of audiobook listened`;
  }

  function record() {
    if (!trackStarted) return;
    const previous = listened[chapter.number] || [];
    const ranges = [...previous];
    const played = audio.played;
    for (let i = 0; i < played.length; i++) {
      const end = played.end(i);
      const to =
        end >= audio.duration - 0.001
          ? track.duration
          : Math.min(end, track.duration);
      ranges.push(ms(track.offset + played.start(i)), ms(track.offset + to));
    }
    const next = coverage(ranges, ms(chapter.duration));
    if (
      next.length === previous.length &&
      next.every((v, i) => v === previous[i])
    )
      return;
    listened = { ...listened, [chapter.number]: next };
    showCoverage();
  }

  function position() {
    return (
      pending ?? Math.min(chapter.duration, track.offset + audio.currentTime)
    );
  }

  function save(force = false) {
    if (!started) return;
    record();
    const seconds = position();
    if (
      lastSaved?.chapter === chapter.number &&
      Math.abs(seconds - lastSaved.seconds) < (force ? 0.01 : 15) &&
      (!force || lastSaved.listened === listened)
    )
      return;
    lastSaved = { chapter: chapter.number, seconds, listened, percent };
    saveProgress(lastSaved);
  }

  function showTime(seconds) {
    const range = find("input");
    range.value = seconds;
    range.setAttribute(
      "aria-valuetext",
      `${clock(seconds)} of ${clock(chapter.duration)}`,
    );
    find(".ab-time").textContent = clock(seconds);
  }

  function setPlaying(value, message = "") {
    playing = value;
    const button = find(".ab-play");
    const label = finished ? "Replay" : playing ? "Pause" : "Play";
    button.setAttribute("aria-label", label);
    button.innerHTML = icon(finished ? "RotateCcw" : label);
    find(".ab-status").textContent = message;
  }

  function failed() {
    attempt++;
    audio.pause();
    setPlaying(
      false,
      "Audio couldn’t load. Check your connection and try again.",
    );
    find(".ab-retry").hidden = false;
    save(true);
  }

  async function play() {
    const id = ++attempt;
    setPlaying(true, "Loading audio…");
    if (loading) return;
    try {
      await audio.play();
    } catch (error) {
      if (id !== attempt) return;
      if (error.name === "NotAllowedError")
        setPlaying(false, "Press play to continue.");
      else failed();
    }
  }

  function releaseTrack() {
    loading?.abort();
    loading = undefined;
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = undefined;
  }

  async function loadTrack(target) {
    releaseTrack();
    const request = (loading = new AbortController());
    try {
      const response = await authenticatedFetch(target.src, {
        signal: request.signal,
      });
      if (!response.ok) throw Error("Missing track");
      const blob = await response.blob();
      if (request.signal.aborted) return;
      loading = undefined;
      objectUrl = URL.createObjectURL(blob);
      audio.src = objectUrl;
      audio.defaultPlaybackRate = audio.playbackRate = Number(
        find("select").value,
      );
      if (playing) play();
    } catch {
      if (!request.signal.aborted) {
        loading = undefined;
        failed();
      }
    }
  }

  function applyPosition() {
    if (finished || pending === undefined || !audio.readyState) return;
    const offset = Math.max(0, pending - track.offset);
    if (offset !== audio.currentTime) audio.currentTime = offset;
    pending = undefined;
  }

  function select(index, seconds, autoplay, reload = false) {
    record();
    const next = chapters[index];
    seconds = Math.max(0, Math.min(seconds, next.duration));
    if (seconds === next.duration && chapters[index + 1])
      return select(index + 1, 0, autoplay);
    if (chapter !== next) {
      chapter = next;
      find(".ab-number").textContent =
        `Chapter ${chapter.number} of ${chapters.length}`;
      find(".ab-player h2").textContent = chapter.title;
      find(".ab-english").textContent = chapter.english;
      find(".ab-read").href = "#chapter/" + chapter.number;
      find(".ab-total").textContent = clock(chapter.duration);
      find("input").max = chapter.duration;
      find(".ab-prev").disabled = index === 0;
      find(".ab-next").disabled = index === chapters.length - 1;
      find("[aria-current]")?.removeAttribute("aria-current");
      find(`[data-index="${index}"]`).setAttribute("aria-current", "true");
    }
    const target = chapter.tracks.findLast((item) => item.offset <= seconds);
    const wasFinished = finished;
    finished = seconds === chapter.duration;
    pending = seconds;
    showTime(seconds);
    if (target !== track || reload || audio.error || wasFinished) {
      attempt++;
      audio.pause();
      trackStarted = false;
      track = target;
      find(".ab-retry").hidden = true;
      find(".ab-verses").textContent =
        track.start === track.end
          ? `Verse ${track.start}`
          : `Verses ${track.start}–${track.end}`;
      find(".ab-text").textContent = track.text;
      loadTrack(track);
      setPlaying(false);
    }
    if (finished) {
      attempt++;
      audio.pause();
      setPlaying(
        false,
        percent === 100 ? "Audiobook complete" : "End of audiobook",
      );
    } else {
      applyPosition();
      if (autoplay && (!playing || audio.paused)) play();
    }
  }

  function bind() {
    const index = () => chapters.indexOf(chapter);
    const jump = (i) => {
      select(i, 0, playing);
      save(true);
    };
    find(".ab-prev").onclick = () => jump(index() - 1);
    find(".ab-next").onclick = () => jump(index() + 1);
    find(".ab-list").onclick = (event) => {
      const button = event.target.closest("button");
      if (!button) return;
      select(Number(button.dataset.index), 0, true);
      save(true);
      find(".ab-play").focus({ preventScroll: true });
      find(".ab-player").scrollIntoView({ block: "nearest" });
    };
    find(".ab-play").onclick = () => {
      if (playing) {
        attempt++;
        audio.pause();
        setPlaying(false);
        save(true);
      } else if (finished) {
        select(0, 0, true, true);
        save(true);
      } else if (!find(".ab-retry").hidden) retry();
      else play();
    };
    const retry = () => select(index(), position(), true, true);
    find(".ab-retry").onclick = retry;
    find("select").onchange = (event) => {
      audio.defaultPlaybackRate = audio.playbackRate = Number(
        event.target.value,
      );
    };
    const range = find("input");
    range.oninput = () => {
      scrubbing = true;
      showTime(range.valueAsNumber);
    };
    range.onchange = () => {
      scrubbing = false;
      select(index(), range.valueAsNumber, playing);
      save(true);
    };
    range.onpointercancel = range.onblur = () => {
      if (!scrubbing) return;
      scrubbing = false;
      showTime(position());
      if (audio.ended && playing) advance();
    };
    audio.addEventListener("loadedmetadata", applyPosition, { signal });
    audio.addEventListener(
      "timeupdate",
      () => {
        if (!scrubbing) showTime(position());
        if (playing) save();
      },
      { signal },
    );
    audio.addEventListener(
      "playing",
      () => {
        if (audio.paused || loading || finished) return;
        setPlaying(true);
        trackStarted = true;
        if (!started) {
          started = true;
          save(true);
        }
      },
      { signal },
    );
    audio.addEventListener(
      "waiting",
      () => {
        if (playing) find(".ab-status").textContent = "Loading audio…";
      },
      { signal },
    );
    audio.addEventListener(
      "pause",
      () => {
        if (playing && !loading && audio.paused && !audio.ended) {
          setPlaying(false);
          save(true);
        }
      },
      { signal },
    );
    audio.addEventListener(
      "error",
      () => {
        if (audio.error) failed();
      },
      { signal },
    );
    function advance() {
      if (!audio.ended || !playing || scrubbing) return;
      const next = chapter.tracks[chapter.tracks.indexOf(track) + 1];
      if (next) select(index(), next.offset, true);
      else if (chapters[index() + 1]) jump(index() + 1);
      else {
        select(index(), chapter.duration, false);
        save(true);
      }
    }
    audio.addEventListener("ended", advance, { signal });
    window.addEventListener("pagehide", () => save(true), { signal });
  }

  async function load() {
    root.innerHTML = `
      <a class="ab-back" href="#book/gita">${icon("ChevronLeft")} Back to Bhagavad Gita</a>
      <h1>Bhagavad Gita</h1>
      <p>Full Hindi audiobook · 18 chapters · 700 verse meanings<br>Narrated by Simran with Sarvam Bulbul</p>
      <div class="ab-content"><p role="status">Loading chapters…</p></div>
      <small>Hindi meanings adapted from <a href="https://readgita.com/" target="_blank" rel="noopener noreferrer">ReadGita.com</a> · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a></small>
    `;
    try {
      const response = await authenticatedFetch("/gita/index.json", { signal });
      if (!response.ok) throw new Error();
      chapters = (await response.json()).chapters.map(prepare);
      if (!chapters.length) throw new Error();
    } catch {
      if (signal.aborted) return;
      find(".ab-content").innerHTML =
        `<div><p role="alert">Couldn’t load the chapters. Check your connection.</p><button class="outline">Retry</button></div>`;
      find(".ab-content button").onclick = load;
      return;
    }
    if (signal.aborted) return;
    find(".ab-content").innerHTML = `
      <div class="ab-player">
        <button class="ab-jump">Browse chapters ↓</button>
        <div class="ab-panel">
          <div class="ab-row"><div><strong class="ab-number"></strong><small class="ab-listened"></small></div>
            <select aria-label="Playback speed">${[0.75, 1, 1.25, 1.5, 1.75, 2].map((rate) => `<option value="${rate}" ${rate === 1 ? "selected" : ""}>${rate}×</option>`).join("")}</select>
          </div>
          <h2 lang="hi"></h2><p class="ab-english"></p>
          <a class="ab-read quiet">${icon("BookOpen")}Read this chapter</a>
          <input type="range" min="0" step="any" aria-label="Chapter position">
          <small class="ab-row"><span class="ab-time"></span><span class="ab-total"></span></small>
          <div class="ab-controls">
            <button class="ab-prev" aria-label="Previous chapter">${icon("ChevronLeft")}</button>
            <button class="ab-play primary"></button>
            <button class="ab-next" aria-label="Next chapter">${icon("ChevronRight")}</button>
          </div>
          <small class="ab-status" role="status"></small><button hidden class="ab-retry">Retry</button>
        </div>
        <h3 class="ab-verses"></h3><p class="ab-text" lang="hi"></p>
      </div>
      <section class="ab-list"><h2>Chapters</h2>
        ${chapters
          .map(
            (item, i) => `<button data-index="${i}">
          <span>${esc(item.number)}</span><span><span lang="hi">${esc(item.title)}</span><small>${esc(item.english)} · ${esc(item.verses)} verses</small></span>
          <small>${clock(item.duration)}</small></button>`,
          )
          .join("")}
      </section>`;
    for (const item of chapters) {
      const ranges = progress?.listened?.[item.number];
      if (Array.isArray(ranges))
        listened[item.number] = coverage(
          ranges.slice(0, 128),
          ms(item.duration),
        );
    }
    showCoverage();
    bind();
    find(".ab-jump").onclick = () => {
      find(".ab-list").scrollIntoView({ block: "start" });
      find(".ab-list [aria-current]")?.focus();
    };
    const index = chapters.findIndex(
      (item) => item.number === (startChapter || progress?.chapter),
    );
    const resume =
      !startChapter && index >= 0 && Number.isFinite(progress?.seconds);
    select(Math.max(0, index), resume ? progress.seconds : 0, autoplay);
    if (finished && autoplay) select(0, 0, true);
  }

  load();
  return () => {
    if (signal.aborted) return;
    controller.abort();
    attempt++;
    save(true);
    releaseTrack();
    root.remove();
  };
}
