import { languages } from "../languages.js";
const sets = ["done", "marks", "days"];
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
    activity: Array.isArray(raw.activity) ? raw.activity.slice(-90) : [],
    _revision: Number.isSafeInteger(raw._revision) ? raw._revision : 0,
  };
  if (typeof raw.last?.book === "string" && Number.isInteger(raw.last.index))
    result.last = raw.last;
  if (
    Number.isInteger(raw.gita?.chapter) &&
    raw.gita.chapter >= 1 &&
    raw.gita.chapter <= 18 &&
    Number.isFinite(raw.gita.seconds) &&
    raw.gita.seconds >= 0
  )
    result.gita = { chapter: raw.gita.chapter, seconds: raw.gita.seconds };
  for (const k of sets)
    result[k] = [
      ...new Set(
        Array.isArray(raw[k])
          ? raw[k].filter((v) => typeof v === "string")
          : [],
      ),
    ];
  for (const k of maps)
    result[k] = Object.fromEntries(
      Object.entries(raw[k] || {}).filter(([, v]) => typeof v === "string"),
    );
  return result;
}

export function mergeProgress(previous, local, remote) {
  const merged = readProgress(remote);
  for (const k of ["lang", "theme", "welcomed", "last", "gita"]) {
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
