import { api, esc } from "./ui.js";
import "./leaderboard.css";

const number = (value) => Number(value).toLocaleString();
const nameHint = "Use 3–24 letters, digits, spaces, underscores or hyphens.";

function rankings({ rows, mine }, by) {
  const extra = mine && !rows.some((row) => row.me);
  if (!rows.length && !extra)
    return "<p>No readers on the leaderboard yet.</p>";
  const row = (reader) => `<tr class="${reader.me ? "lb-me" : ""}">
    <td>${number(reader.rank)}</td>
    <th scope="row"><bdi>${esc(reader.name)}</bdi>${reader.me ? " · You" : ""}</th>
    <td>${number(reader[by])}</td></tr>`;
  return `<table aria-label="Top 20 readers by ${by}">
    <thead><tr><th scope="col">Rank</th><th scope="col">Reader</th>
    <th scope="col">${by === "minutes" ? "Minutes" : "Books"}</th></tr></thead>
    <tbody>${rows.map(row).join("")}</tbody>
    ${extra ? `<tfoot>${row(mine)}</tfoot>` : ""}</table>`;
}

export function mountLeaderboard(element, { signedIn, login, stats }) {
  element.innerHTML = `<section class="card leaderboard" aria-label="Leaderboard">
    <div class="lb-heading"><h2>Leaderboard</h2>
      <div role="group" aria-label="Rank readers by">
        <button type="button" value="minutes" aria-pressed="true">Minutes</button>
        <button type="button" value="books" aria-pressed="false">Books</button>
      </div>
    </div>
    <details><summary>How rankings work</summary>
      <small>Minutes combine active reading time since launch and unique Hindi Gita audio played. Finish all 18 Gita chapters by reading or listening to count one book. Completing an imported book counts while it stays on your shelf. Previews never count as books. Ties share a rank. Rankings use the honor system.</small>
    </details>
    <small>Anyone can view the top 20. Join to share your public name and totals. Your email and book titles stay private. You can leave anytime.</small>
    <div class="lb-account"></div>
    <small role="alert"></small>
    <small role="status"></small>
    <div class="lb-results"></div>
  </section>`;
  const root = element.firstElementChild;
  const tabs = root.querySelectorAll("[aria-pressed]");
  const account = root.querySelector(".lb-account");
  const results = root.querySelector(".lb-results");
  const status = root.querySelector('[role="status"]');
  const error = root.querySelector('[role="alert"]');
  let by = "minutes";
  let request = 0;

  function showAccount(mine) {
    if (!signedIn) {
      account.innerHTML =
        '<button type="button" class="outline">Sign in to join</button>';
      account.firstElementChild.onclick = () => login();
      return;
    }
    account.innerHTML = `<div class="lb-actions">
      <strong>${mine ? `#${number(mine.rank)} · <bdi>${esc(mine.name)}</bdi>` : "Your totals"}</strong>
      <span>${number(stats.minutes)} min · ${number(stats.books)} ${stats.books === 1 ? "book" : "books"}</span>
      <button type="button" class="outline" aria-expanded="false">${mine ? "Rename" : "Join leaderboard"}</button>
      ${mine ? '<button type="button" class="quiet">Leave</button>' : ""}
    </div>
    <form hidden>
      <label>Public name<input required autocomplete="off" value="${esc(mine?.name)}" aria-describedby="lb-hint"></label>
      <small id="lb-hint">${nameHint}</small>
      <div class="lb-actions"><button class="primary">${mine ? "Save name" : "Join publicly"}</button>
      <button type="button">Cancel</button></div>
    </form>`;
    const toggle = account.querySelector(".outline");
    const form = account.querySelector("form");
    const input = form.querySelector("input");
    toggle.onclick = () => {
      form.hidden = !form.hidden;
      toggle.setAttribute("aria-expanded", String(!form.hidden));
      error.textContent = "";
      (form.hidden ? toggle : input).focus();
    };
    form.querySelector('[type="button"]').onclick = toggle.onclick;
    form.onsubmit = (event) => {
      event.preventDefault();
      const name = input.value.trim();
      if (
        !/^[\p{L}\p{N}][\p{L}\p{M}\p{N} _-]{2,23}$/u.test(name.normalize("NFC"))
      ) {
        error.textContent = nameHint;
        input.focus();
        return;
      }
      save({ name });
    };
    if (mine) account.querySelector(".quiet").onclick = () => save();
  }

  async function save(data) {
    const controls = root.querySelectorAll("button, input");
    controls.forEach((control) => (control.disabled = true));
    error.textContent = "";
    status.textContent = "Saving…";
    try {
      await api("leaderboard", data, data ? "PUT" : "DELETE");
    } catch (err) {
      status.textContent = "";
      error.textContent =
        err.status === 401
          ? "Please sign in again to make changes."
          : err.status === 409 || err.status === 400
            ? "That name isn’t available. Try another."
            : "Couldn’t save your changes. Please try again.";
      return;
    } finally {
      controls.forEach((control) => (control.disabled = false));
    }
    await load(data ? "Public name saved." : "You left the leaderboard.");
  }

  async function load(message = "") {
    const id = ++request;
    results.replaceChildren();
    account.replaceChildren();
    error.textContent = "";
    status.textContent = "Loading rankings…";
    try {
      const data = await api(`leaderboard?by=${by}`);
      if (id !== request) return;
      results.innerHTML = rankings(data, by);
      showAccount(data.mine);
      status.textContent = message;
      if (message)
        account.querySelector("button").focus({ preventScroll: true });
    } catch {
      if (id !== request) return;
      status.textContent = message;
      results.innerHTML =
        '<button type="button" class="outline">Retry</button>';
      results.firstElementChild.onclick = () => load();
      error.textContent = "Couldn’t load rankings. Please try again.";
    }
  }

  for (const tab of tabs) {
    tab.onclick = () => {
      if (tab.value === by) return;
      by = tab.value;
      tabs.forEach((button) =>
        button.setAttribute("aria-pressed", String(button === tab)),
      );
      load();
    };
  }
  load();
}
