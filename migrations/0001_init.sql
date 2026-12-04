-- Family Calendar D1 schema

CREATE TABLE IF NOT EXISTS travel (
  id TEXT PRIMARY KEY,
  person TEXT NOT NULL CHECK (person IN ('daddy', 'mommy')),
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_travel_dates ON travel (start_date, end_date);

CREATE TABLE IF NOT EXISTS lunch_days (
  date TEXT PRIMARY KEY,
  status TEXT NOT NULL CHECK (status IN ('school_foodies', 'packed', 'no_school')),
  note TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  person TEXT NOT NULL CHECK (person IN ('rami', 'daddy', 'mommy', 'family')),
  date TEXT NOT NULL,
  start_time TEXT,
  end_time TEXT,
  category TEXT NOT NULL DEFAULT 'activity' CHECK (category IN ('activity', 'medical', 'school', 'other')),
  location TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_events_date ON events (date);

CREATE TABLE IF NOT EXISTS recurring_rules (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  person TEXT NOT NULL CHECK (person IN ('rami', 'daddy', 'mommy', 'family')),
  days_of_week TEXT NOT NULL, -- JSON array of ISO weekday numbers [1..7], 1=Mon..7=Sun
  start_time TEXT NOT NULL,
  end_time TEXT,
  category TEXT NOT NULL DEFAULT 'activity' CHECK (category IN ('activity', 'medical', 'school', 'other')),
  location TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  start_date TEXT,
  end_date TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS recurring_exceptions (
  id TEXT PRIMARY KEY,
  rule_id TEXT NOT NULL REFERENCES recurring_rules(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('cancel', 'override')),
  show_canceled INTEGER NOT NULL DEFAULT 1,
  override_title TEXT,
  override_start_time TEXT,
  override_end_time TEXT,
  override_location TEXT,
  override_notes TEXT,
  updated_at TEXT NOT NULL,
  UNIQUE (rule_id, date)
);

CREATE INDEX IF NOT EXISTS idx_recurring_exceptions_date ON recurring_exceptions (date);

CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
