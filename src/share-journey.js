import { dialog, icon, modal } from "./ui.js";
import "./share-journey.css";

const url = "https://bookworm.4nkitd.workers.dev/";

function stat(value, unit) {
  if (!Number.isSafeInteger(value) || value <= 0) return "";
  return `${value} ${unit}${value === 1 ? "" : "s"}`;
}

export function shareJourney({ streak, lessons, chapters, books, minutes }) {
  const stats = [
    Number.isSafeInteger(streak) && streak > 0 && `${streak}-day streak`,
    stat(lessons, "lesson"),
    stat(chapters, "chapter"),
    stat(books, "book"),
    stat(minutes, "minute"),
  ].filter(Boolean);
  const intro = stats.length
    ? `My reading journey on Bookworm so far:\n${stats.join(" · ")}`
    : "I’m starting a daily reading habit with Bookworm!";
  const post = `${intro}\n\nWant to read along with me? Try Bookworm: ${url}`;
  const native =
    typeof navigator.share === "function" &&
    (!navigator.canShare || navigator.canShare({ text: post }));

  modal(
    "Share your journey",
    `<div class="share-journey">
      <label for="journey-post">Edit your post</label>
      <textarea id="journey-post" rows="7" maxlength="280" aria-describedby="journey-limit"></textarea>
      <small id="journey-limit"><span></span> <span aria-live="polite"></span></small>
      <div class="share-actions">
        <a class="outline" target="_blank" rel="noopener noreferrer">Share on X</a>
        <a class="outline" target="_blank" rel="noopener noreferrer">WhatsApp</a>
        <button type="button" class="${native ? "outline" : "primary"}">Copy post</button>
        ${native ? `<button type="button" class="primary">${icon("Share2")}More options</button>` : ""}
      </div>
      <small role="status"></small>
    </div>`,
  );

  const field = dialog.querySelector("textarea");
  const [limit, warning] = dialog.querySelectorAll("#journey-limit span");
  const status = dialog.querySelector('[role="status"]');
  const [x, whatsapp, copy, share] =
    dialog.querySelectorAll(".share-actions > *");

  function update() {
    status.textContent = "";
    const text = field.value;
    const empty = !text.trim();
    const weighted = text
      .replaceAll(url, "x".repeat(23))
      .replace(
        /[^\u0000-\u10ff\u2000-\u200d\u2010-\u201f\u2032-\u2037]/gu,
        "xx",
      ).length;
    limit.textContent = `${text.length}/280`;
    warning.textContent = weighted > 280 ? "Shorten your post for X." : "";
    const query = new URLSearchParams({ text });
    if (empty || weighted > 280) x.removeAttribute("href");
    else x.href = `https://twitter.com/intent/tweet?${query}`;
    if (empty) whatsapp.removeAttribute("href");
    else whatsapp.href = `https://wa.me/?${query}`;
    copy.disabled = empty;
    if (share) share.disabled = empty;
  }

  field.value = post;
  field.addEventListener("input", update);
  update();

  copy.onclick = async () => {
    const text = field.value;
    try {
      await navigator.clipboard.writeText(text);
      if (field.value === text) status.textContent = "Post copied.";
    } catch {
      if (!dialog.open || !field.isConnected) return;
      field.focus();
      field.select();
      status.textContent = "Post selected. Use your device’s Copy command.";
    }
  };
  if (share)
    share.onclick = async () => {
      status.textContent = "";
      try {
        await navigator.share({ text: field.value });
      } catch (error) {
        if (error.name !== "AbortError")
          status.textContent = "Couldn’t open sharing. Try Copy post instead.";
      }
    };
}
