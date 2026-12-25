import { api, choices, icon, languages } from "./ui.js";
import "./learning.css";

function lifetime(root) {
  const controller = new AbortController();
  const { signal } = controller;
  const dialog = root.closest("dialog");
  const dispose = () => controller.abort();
  const observer = new MutationObserver(() => {
    if (!root.isConnected || (dialog && !dialog.open)) dispose();
  });
  observer.observe(document.body, { childList: true, subtree: true });
  signal.addEventListener("abort", () => observer.disconnect());
  dialog?.addEventListener("close", () => {
    if (!dialog.open) dispose();
  }, { signal });
  window.addEventListener(
    "pagehide",
    (event) => {
      if (!event.persisted) dispose();
    },
    { signal },
  );
  return signal;
}

function dictation(root, lang, quiz, signal) {
  const voice = root.querySelector(".learn-voice");
  const field = root.querySelector("textarea");
  const check = root.querySelector(".primary");
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    voice.textContent =
      "Voice input is unavailable in this browser. You can still type.";
    return;
  }
  voice.innerHTML = `<select aria-label="Spoken language">${choices({ hi: languages.hi, en: languages.en }, lang === "en" ? "en" : "hi")}</select>
    <button type="button" class="outline">Record</button>
    <button type="button" hidden>Discard</button>
    <small role="status"></small>`;
  const select = voice.querySelector("select");
  const [action, discard] = voice.querySelectorAll("button");
  const status = voice.querySelector("small");
  let recorder, clip, timer, pending;

  function release() {
    clearTimeout(timer);
    if (recorder?.state === "recording") recorder.stop();
    recorder?.stream.getTracks().forEach((track) => track.stop());
    recorder = null;
  }

  function reset(message = "") {
    pending = null;
    release();
    clip = null;
    action.textContent = "Record";
    action.disabled = select.disabled = false;
    discard.hidden = true;
    status.textContent = message;
    voice.classList.remove("recording");
    if (check) check.disabled = !field.value.trim();
  }

  function stop() {
    clearTimeout(timer);
    action.disabled = true;
    if (recorder.state === "recording") recorder.stop();
  }

  async function record() {
    if (check) check.disabled = true;
    action.disabled = select.disabled = true;
    discard.hidden = false;
    status.textContent = "Waiting for microphone access…";
    let stream;
    const request = (pending = {});
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (pending !== request || signal.aborted) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const current = new MediaRecorder(stream);
      recorder = current;
      const chunks = [];
      current.ondataavailable = ({ data }) => chunks.push(data);
      current.onerror = () => {
        if (recorder === current)
          reset("Recording failed. Try again or type instead.");
      };
      current.onstop = () => {
        if (recorder !== current) return;
        release();
        clip = new Blob(chunks, { type: current.mimeType });
        if (!clip.size) return reset("No audio captured. Try again.");
        voice.classList.remove("recording");
        action.disabled = false;
        action.textContent = "Transcribe";
        status.textContent =
          "Transcribe sends this recording to Sarvam and uses credits.";
      };
      current.start();
      timer = setTimeout(stop, 25000);
      voice.classList.add("recording");
      action.disabled = discard.hidden = false;
      action.textContent = "Stop";
      status.textContent = "Recording up to 25 seconds. Nothing has been sent.";
    } catch {
      stream?.getTracks().forEach((track) => track.stop());
      if (pending === request)
        reset("Couldn’t record. Check microphone permissions or type instead.");
    }
  }

  async function transcribe() {
    const form = new FormData();
    const ext = clip.type.includes("mp4")
      ? "mp4"
      : clip.type.includes("ogg")
        ? "ogg"
        : "webm";
    form.append("file", clip, `voice.${ext}`);
    form.append("lang", select.value);
    action.disabled = discard.hidden = true;
    status.textContent = "Transcribing…";
    try {
      const { text } = await api(
        quiz ? "transcribe" : "dictate",
        form,
        "POST",
        signal,
      );
      if (signal.aborted) return;
      if (!text?.trim()) return reset("No speech detected. Try again.");
      const combined = [field.value.trimEnd(), text.trim()]
        .filter(Boolean)
        .join(" ");
      if (combined.length > field.maxLength)
        return reset(`Transcript exceeds the ${field.maxLength}-character limit. Your text is unchanged. Copy what fits: ${text.trim()}`);
      field.value = combined;
      field.dispatchEvent(new Event("input", { bubbles: true }));
      reset("Transcript added. You can edit it below.");
      field.focus();
    } catch (error) {
      action.disabled = discard.hidden = false;
      status.textContent = `${error.message} Retrying transcription uses credits.`;
    }
  }

  action.onclick = () => (recorder ? stop() : clip ? transcribe() : record());
  discard.onclick = () => {
    reset("Recording discarded.");
    action.focus();
  };
  const cancel = () => {
    if (select.disabled && !clip) reset("Recording cancelled.");
  };
  signal.addEventListener("abort", () => reset());
  window.addEventListener("pagehide", cancel, { signal });
  voice.closest("details").addEventListener(
    "toggle",
    (event) => {
      if (!event.target.open) cancel();
    },
    { signal },
  );
  if (!quiz)
    document
      .querySelector("dialog")
      ?.addEventListener("beforetoggle", cancel, { signal });
}

export function mountLearning(
  element,
  { lang, text, hasKey, openSettings, getNote, saveNote },
) {
  element.innerHTML = `<section class="learning" aria-label="Study tools">
    ${
      text && hasKey
        ? `<details><summary>${icon("BookOpen")}Explain this passage</summary>
      <small>Send this passage to Sarvam for an AI explanation using your credits. AI can make mistakes.</small>
      <button type="button" class="outline">Get explanation</button>
      <div class="learn-result" role="status"></div></details>`
        : ""
    }
    <details class="learn-note"><summary>${icon("Bookmark")}My reflection</summary>
      ${hasKey ? `<div class="learn-voice"></div>` : ""}
      <textarea aria-label="My reflection" rows="3" maxlength="4000" placeholder="What will you take away from this passage?"></textarea>
      <small role="status" class="learn-saved"></small></details>
    ${hasKey ? "" : `<button type="button" class="learn-connect">Connect Sarvam for ${text ? "explanations and " : ""}voice input</button>`}
  </section>`;
  const root = element.firstElementChild;
  const field = root.querySelector("textarea");
  const saved = root.querySelector(".learn-saved");
  const summary = root.querySelector(".learn-note summary");
  field.value = getNote() ?? "";
  const mark = () => summary.classList.toggle("has-note", !!field.value.trim());
  mark();
  field.oninput = () => {
    try {
      saveNote(field.value);
      mark();
      saved.textContent = field.value
        ? "Reflection updated"
        : "Reflection cleared";
    } catch {
      saved.textContent = "Couldn’t save. Copy your reflection before leaving.";
    }
  };
  if (!hasKey) {
    root.querySelector("button").onclick = () => openSettings();
    return;
  }
  const signal = lifetime(root);
  dictation(root, lang, false, signal);
  if (!text) return;
  const explain = root.querySelector("button");
  const result = root.querySelector(".learn-result");
  explain.onclick = async () => {
    explain.disabled = true;
    result.textContent = "Preparing explanation…";
    try {
      const response = await api("explain", { text, lang }, "POST", signal);
      if (!response.text?.trim()) throw new Error("No explanation returned.");
      result.lang = lang === "hr" ? "bgc" : lang;
      result.textContent = response.text;
      explain.hidden = true;
    } catch (error) {
      result.textContent = error.message;
      explain.disabled = false;
    }
  };
}

export function mountAnswer(element, { lesson, lang, hasKey, finish }) {
  if (!hasKey) {
    element.innerHTML = `<small class="learning">Connect Sarvam in Profile to answer in your own words using credits.</small>`;
    return;
  }
  element.innerHTML = `<details class="learning"><summary>Answer in your own words</summary>
    <div class="learn-voice"></div>
    <textarea rows="2" maxlength="2500" aria-label="Your answer" placeholder="Type or record your answer…"></textarea>
    <small>Checking sends the question, expected answer and your response to Sarvam and uses credits.</small>
    <button type="button" class="primary" disabled>Check answer</button>
    <small role="status" class="learn-feedback"></small></details>`;
  const root = element.firstElementChild;
  const signal = lifetime(root);
  const field = root.querySelector("textarea");
  const check = root.querySelector(".primary");
  const feedback = root.querySelector(".learn-feedback");
  dictation(root, lang, true, signal);
  field.oninput = () => {
    check.disabled =
      !field.value.trim() || !!root.querySelector("select:disabled");
    feedback.textContent = "";
  };
  check.onclick = async () => {
    root.closest("dialog")?.querySelector('[role="alert"]')?.remove();
    check.disabled = field.readOnly = true;
    const record = root.querySelector(".learn-voice button");
    if (record) record.disabled = true;
    feedback.textContent = "Checking answer…";
    try {
      const result = await api(
        "assess",
        {
          question: lesson.question,
          expected: lesson.choices[lesson.answer],
          answer: field.value.trim(),
        },
        "POST",
        signal,
      );
      if (signal.aborted) return;
      if (result.correct === true) return await finish();
      feedback.textContent =
        "Try rephrasing your answer or choose an option above.";
    } catch (error) {
      feedback.textContent = error.message;
    } finally {
      if (record) record.disabled = false;
      check.disabled = field.readOnly = false;
    }
  };
}
