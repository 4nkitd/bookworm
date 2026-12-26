import { statsFor } from "./stats.js";

async function totals(db, id) {
  const progress = await db
    .prepare("SELECT progress FROM accounts WHERE id=?")
    .bind(id)
    .first("progress");
  const { results } = await db
    .prepare(
      `SELECT b.id,json_array_length(s.summary,'$.lessons') AS total
    FROM books b JOIN book_summaries s ON b.id=s.book_id WHERE b.account_id=?`,
    )
    .bind(id)
    .all();
  return statsFor(JSON.parse(progress || "{}"), results);
}

export async function refreshRank(db, id) {
  if (
    !(await db
      .prepare("SELECT 1 FROM leaderboard WHERE account_id=?")
      .bind(id)
      .first())
  )
    return;
  const score = await totals(db, id);
  await db
    .prepare("UPDATE leaderboard SET minutes=?,books=? WHERE account_id=?")
    .bind(score.minutes, score.books, id)
    .run();
}

export async function leaderboard(db, account, method, by, input) {
  const id = account?.id ?? -1;
  const reply = (value, status = 200) =>
    Response.json(value, {
      status,
      headers: { "Cache-Control": "private, no-store" },
    });
  if (method === "GET") {
    const field = by === "books" ? "books" : "minutes";
    const { results } = await db
      .prepare(
        `WITH ranked AS (
      SELECT name,minutes,books,account_id=? AS me,rank() OVER (ORDER BY ${field} DESC) AS rank,
        row_number() OVER (ORDER BY ${field} DESC,account_id ASC) AS pos FROM leaderboard
    ) SELECT name,minutes,books,me,rank FROM ranked WHERE pos<=20 OR me=1 ORDER BY pos`,
      )
      .bind(id)
      .all();
    const entries = results.map((row) => ({ ...row, me: !!row.me }));
    return reply({
      rows: entries.slice(0, 20),
      mine: entries.find((r) => r.me) ?? null,
    });
  }
  if (!account) return reply({ error: "Sign in required" }, 401);
  if (method === "DELETE") {
    await db
      .prepare("DELETE FROM leaderboard WHERE account_id=?")
      .bind(id)
      .run();
    return reply({ ok: true });
  }
  const name =
    typeof input?.name === "string" ? input.name.trim().normalize("NFC") : "";
  if (!/^[\p{L}\p{N}][\p{L}\p{M}\p{N} _-]{2,23}$/u.test(name))
    return reply({ error: "Choose a public name." }, 400);
  const { minutes, books } = await totals(db, id);
  const normalized = name.toLowerCase();
  const result = await db
    .prepare(
      `INSERT INTO leaderboard(account_id,name,normalized,minutes,books)
    SELECT ?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM leaderboard WHERE normalized=? AND account_id<>?)
    ON CONFLICT(account_id) DO UPDATE SET name=excluded.name,normalized=excluded.normalized,
      minutes=excluded.minutes,books=excluded.books RETURNING account_id`,
    )
    .bind(id, name, normalized, minutes, books, normalized, id)
    .first();
  return result
    ? reply({ ok: true })
    : reply({ error: "Name already in use." }, 409);
}
