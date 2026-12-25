CREATE TABLE IF NOT EXISTS reminders (
  account_id INTEGER PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  endpoint TEXT UNIQUE,
  keys TEXT,
  zone TEXT NOT NULL,
  start_hour INTEGER NOT NULL,
  end_hour INTEGER NOT NULL,
  last_day TEXT
);
