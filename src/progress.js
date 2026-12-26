import { languages } from "../languages.js";
import { listening } from "./listening.js";
const sets = ["done", "marks", "days", "chapters"];
const maps = ["voices", "translations", "notes"];

export function readProgress(value) {
  const raw = value || {};
  const result = {
    lang:
      typeof raw.lang === "string" && Object.hasOwn(languages, raw.lang)
        ? raw.lang
        : "hi",
    theme: ["day", "night", "auto"].includes(raw.theme) ? raw.theme : "day",
    welcomed: !!raw.welcomed,
    history: {},
    readingSeconds:
      Number.isSafeInteger(raw.readingSeconds) && raw.readingSeconds >= 0
        ? raw.readingSeconds
        : 0,
    activity: Array.isArray(raw.activity) ? raw.activity.slice(-90) : [],
    _revision: Number.isSafeInteger(raw._revision) ? raw._revision : 0,
  };
  if (typeof raw.last?.book === "string" && Number.isInteger(raw.last.index))
    result.last = raw.last;
  if (raw.gita) result.gita = listening(raw.gita);
  for (const k of sets)
    result[k] = [
      ...new Set(
        Array.isArray(raw[k])
          ? raw[k].filter((v) =>
              k === "chapters"
                ? Number.isInteger(v) && v >= 1 && v <= 18
                : typeof v === "string",
            )
          : [],
      ),
    ];
  for (const k of maps)
    result[k] = Object.fromEntries(
      Object.entries(raw[k] || {}).filter(([, v]) => typeof v === "string"),
    );
  for (const [id, entry] of Object.entries(raw.history || {})) {
    if (!entry) continue;
    result.history[id] = {
      started: Number(entry.started) || 0,
      updated: Number(entry.updated) || 0,
      mode:
        id === "gita" && ["audio", "chapter"].includes(entry.mode)
          ? entry.mode
          : "read",
      chapter:
        Number.isInteger(entry.chapter) &&
        entry.chapter >= 1 &&
        entry.chapter <= 18
          ? entry.chapter
          : null,
      index: Number.isInteger(entry.index) ? entry.index : null,
    };
  }
  for (const ref of [
    ...result.done,
    ...result.marks,
    ...Object.keys(result.notes),
  ]) {
    const [id] = ref.split(":");
    result.history[id] ??= {
      started: 0,
      updated: 0,
      mode: "read",
      index: null,
    };
  }
  if (result.last)
    result.history[result.last.book] ??= {
      started: 0,
      updated: 0,
      mode: "read",
      index: result.last.index,
    };
  if (result.gita)
    result.history.gita ??= {
      started: 0,
      updated: 0,
      mode: "audio",
      index: null,
    };
  return result;
}

export function recordVisit(state, book, mode, index, now = Date.now()) {
  const prior = state.history[book];
  state.history[book] = {
    started: prior?.started ?? now,
    updated: now,
    mode,
    index:
      mode === "chapter"
        ? (prior?.index ?? null)
        : (index ?? prior?.index ?? null),
    chapter: mode === "chapter" ? index : (prior?.chapter ?? null),
  };
}

export function mergeProgress(previous, local, remote) {
  const merged = readProgress(remote);
  merged.readingSeconds += Math.max(
    0,
    local.readingSeconds - previous.readingSeconds,
  );
  for (const id of Object.keys(previous.history))
    if (!local.history[id]) delete merged.history[id];
  for (const [id, entry] of Object.entries(local.history)) {
    if (JSON.stringify(previous.history[id]) === JSON.stringify(entry))
      continue;
    const old = merged.history[id];
    if (!old) merged.history[id] = entry;
    else
      merged.history[id] = {
        ...(old.updated > entry.updated ? old : entry),
        started: Math.min(old.started, entry.started),
      };
  }
  if (
    local.gita &&
    JSON.stringify(previous.gita) !== JSON.stringify(local.gita)
  )
    merged.gita = listening(local.gita, remote.gita);
  for (const k of ["lang", "theme", "welcomed", "last"]) {
    if (JSON.stringify(previous[k]) !== JSON.stringify(local[k]))
      merged[k] = local[k];
  }
  for (const k of sets) {
    const before = new Set(previous[k]),
      after = new Set(local[k]),
      combined = new Set(merged[k]);
    for (const item of before) if (!after.has(item)) combined.delete(item);
    for (const item of after) if (!before.has(item)) combined.add(item);
    merged[k] = [...combined];
  }
  for (const k of maps) {
    for (const key of Object.keys(previous[k]))
      if (!Object.hasOwn(local[k], key)) delete merged[k][key];
    for (const [key, v] of Object.entries(local[k]))
      if (previous[k][key] !== v) merged[k][key] = v;
  }
  if (JSON.stringify(local.activity) !== JSON.stringify(previous.activity)) {
    const seen = new Set(previous.activity.map((a) => JSON.stringify(a)));
    merged.activity = merged.activity
      .concat(local.activity.filter((a) => !seen.has(JSON.stringify(a))))
      .slice(-90);
  }
  merged.translations = Object.fromEntries(
    Object.entries(merged.translations).slice(-30),
  );
  return merged;
}

export function progressSync(account, api) {
  let shown = readProgress(account.state),
    stored = shown;
  return async (snapshot) => {
    for (let attempt = 0; attempt < 3; attempt++) {
      const state = mergeProgress(shown, snapshot, stored);
      try {
        const response = await api(
          "state",
          { state, email: account.email, revision: stored._revision },
          "PUT",
        );
        shown = snapshot;
        stored = { ...state, _revision: response.revision };
        return;
      } catch (error) {
        if (error.status !== 409) throw error;
        const latest = await api("me");
        if (latest.email !== account.email)
          throw Error("Account changed. Reload before continuing.");
        stored = readProgress(latest.state);
      }
    }
    throw Error("Progress changed in another window. Please retry.");
  };
}
