import { languages, englishNames, bcp47 } from "../languages.js";
import { voices } from "../voices.js";
import "./language-picker.css";

let pickerId = 0;

export function mountPicker(element, { value, onChange }) {
  const name = `language-picker-${++pickerId}`;
  element.innerHTML = `<div class="language-picker">
    <input type="search" aria-label="Search languages" placeholder="Search languages" autocomplete="off">
    <div class="language-options" role="radiogroup" aria-label="Language"></div>
    <small role="status"></small>
  </div>`;
  const search = element.querySelector('input[type="search"]');
  const list = element.querySelector(".language-options");
  const status = element.querySelector('[role="status"]');

  const rows = Object.entries(languages).map(([code, native]) => {
    const english = englishNames[code];
    const label = document.createElement("label");
    label.className = "choice";
    label.innerHTML = `<span><bdi lang="${bcp47(code)}">${native}</bdi>
      ${english === native ? "" : `<small lang="en">${english}</small>`}</span>
      <span class="language-mode">${Object.hasOwn(voices, code) ? "Audio + text" : "Text only"}</span>
      <input type="radio" name="${name}" value="${code}">`;
    const radio = label.querySelector("input");
    radio.checked = code === value;
    radio.addEventListener("change", () => onChange(code));
    list.append(label);
    return { label, radio, terms: `${native} ${english}`.toLowerCase() };
  });

  function filter() {
    const query = search.value.trim().toLowerCase();
    let matches = 0;
    for (const { label, radio, terms } of rows) {
      label.hidden = radio.disabled = !terms.includes(query);
      if (!label.hidden) matches++;
      if (radio.checked && !query) list.prepend(label);
    }
    list.scrollTop = 0;
    status.textContent = matches ? "" : "No languages found.";
  }

  search.addEventListener("input", filter);
  filter();
}
