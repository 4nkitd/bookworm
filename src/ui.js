import {
  createElement,
  House,
  LibraryBig,
  Route,
  CircleUserRound,
  Flame,
  Bell,
  Check,
  Headphones,
  Play,
  Pause,
  ChevronLeft,
  ChevronRight,
  BookOpen,
  Languages,
  Bookmark,
  Star,
  Plus,
  CloudUpload,
  LockKeyhole,
  Volume2,
  LampDesk,
  X,
  Settings2,
  Search,
  Trash2,
  RotateCcw,
  RotateCw,
  Download,
  Share2,
} from "lucide";
const icons = {
  House,
  LibraryBig,
  Route,
  CircleUserRound,
  Flame,
  Bell,
  Check,
  Headphones,
  Play,
  Pause,
  ChevronLeft,
  ChevronRight,
  BookOpen,
  Languages,
  Bookmark,
  Star,
  Plus,
  CloudUpload,
  LockKeyhole,
  Volume2,
  LampDesk,
  X,
  Settings2,
  Search,
  Trash2,
  RotateCcw,
  RotateCw,
  Download,
  Share2,
};
export const icon = (name) =>
  createElement(icons[name], { "aria-hidden": "true" }).outerHTML;
export const $ = (selector) => document.querySelector(selector);
export const esc = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
import { bcp47 } from "../languages.js";
export { languages } from "../languages.js";
export const choices = (list, current) =>
  Object.entries(list)
    .map(
      ([id, name]) =>
        `<option value="${esc(id)}" ${id === current ? "selected" : ""}>${esc(name)}</option>`,
    )
    .join("");
export const logo =
  '<a class="logo" href="#home"><img src="/worm.svg" alt="">Bookworm</a>';
export const landscape = '<img class="art" src="/riverside.svg" alt="">';
export const cover = (b) =>
  ["gita", "veda", "upanishads"].includes(b.id)
    ? `<img class="cover" src="/${b.id === "veda" ? "rigveda" : b.id}.svg" alt="${esc(b.title)}">`
    : `<span class="cover personal">${esc(b.title)}</span>`;
export const bar = (p) =>
  `<div class="bar"><div style="width:${p}%"></div></div>`;
export const btn = (action, label, ic = "", cls = "primary") => {
  const [type, value] = action.split(":");
  let attrs = "";
  if (type === "filter" || type === "lang")
    attrs = ` aria-pressed="${cls === "selected"}"`;
  if (type === "lang") attrs += ` lang="${bcp47(value)}"`;
  return `<button type="button" data-act="${action}" class="${cls}"${attrs}>${ic ? icon(ic) : ""}${label}</button>`;
};
export const symbol = (action, label, ic) =>
  `<button type="button" aria-label="${label}" title="${label}" data-act="${action}">${icon(ic)}</button>`;
export const link = (url, label, ic = "", cls = "primary") => {
  let attrs = "";
  if (cls === "selected") attrs = ' aria-current="page"';
  if (cls === "avatar") attrs = ` aria-label="Profile (${label})"`;
  if (cls === "pill")
    attrs = ` aria-label="${label} day streak · View journey"`;
  return `<a href="#${url}" class="${cls}"${attrs}>${ic ? icon(ic) : ""}${label}</a>`;
};
export const dialog = $("dialog");
dialog.addEventListener("close", () => {
  if (!dialog.open) dialog.replaceChildren();
});
export function modal(title, body) {
  dialog.innerHTML = `<div class="line"><h2 id="dialog-title">${title}</h2>${symbol("close", "Close", "X")}</div>${body}`;
  if (dialog.open) dialog.querySelector('[data-act="close"]').focus();
  else dialog.showModal();
}
let timer;
export function toast(message) {
  clearTimeout(timer);
  $("#toast").textContent = message;
  timer = setTimeout(() => ($("#toast").textContent = ""), 5000);
}
export async function authenticatedFetch(url, options) {
  const response = await fetch(url, { ...options, cache: "no-store" });
  if (
    response.status === 401 &&
    ![
      "/api/me",
      "/api/register",
      "/api/login",
      "/api/google",
      "/api/google/start",
    ].includes(url)
  ) {
    window.dispatchEvent(new Event("bookworm-signout"));
  }
  return response;
}
export async function api(path, data, method = data ? "POST" : "GET", signal) {
  const form = data instanceof FormData;
  const response = await authenticatedFetch("/api/" + path, {
    method,
    signal,
    headers: form ? {} : { "Content-Type": "application/json" },
    body: form ? data : JSON.stringify(data),
  });
  if (!response.ok) {
    const message = (await response.json().catch(() => ({}))).error;
    throw Object.assign(
      new Error(message || `Request failed (${response.status})`),
      { status: response.status },
    );
  }
  return path === "speech" ? response.blob() : response.json();
}
