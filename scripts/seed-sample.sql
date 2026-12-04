-- Optional sample seed data for local previewing.
-- Uses SQLite date('now', '-8 hours', ...) so dates always land on the current SF week.
-- Run locally with:
--   npx wrangler d1 execute family-calendar-db --local --file=scripts/seed-sample.sql

-- Recurring weekly activities for Rami
INSERT OR REPLACE INTO recurring_rules (
  id, title, person, days_of_week, start_time, end_time, category, location, notes, start_date, end_date, active, created_at, updated_at
) VALUES
  ('rule-wushu', 'Wushu', 'rami', '[2,4]', '16:30', '17:30', 'activity', 'Wushu Studio', 'Bring water bottle & sash', NULL, NULL, 1, datetime('now'), datetime('now')),
  ('rule-mrmath', 'Mr Math', 'rami', '[3]', '15:45', '16:45', 'activity', 'Mr Math Center', 'Bring folder', NULL, NULL, 1, datetime('now'), datetime('now')),
  ('rule-synth', 'Synthesis', 'rami', '[5]', '16:00', '17:00', 'activity', 'Online (iPad)', 'Join 5 min early', NULL, NULL, 1, datetime('now'), datetime('now'));

-- Travel spans relative to today (SF local date)
INSERT OR REPLACE INTO travel (
  id, person, start_date, end_date, label, notes, created_at, updated_at
) VALUES
  ('trv-daddy-1', 'daddy', date('now', '-8 hours', '+1 day'), date('now', '-8 hours', '+3 days'), 'NYC', 'Back Thursday night', datetime('now'), datetime('now')),
  ('trv-mommy-1', 'mommy', date('now', '-8 hours', '+5 days'), date('now', '-8 hours', '+6 days'), 'Detroit', 'Flight arrives 8pm', datetime('now'), datetime('now'));

-- School Foodies lunch days (no packed lunch needed)
INSERT OR REPLACE INTO lunch_days (date, status, note, updated_at) VALUES
  (date('now', '-8 hours'), 'school_foodies', 'Pasta day', datetime('now')),
  (date('now', '-8 hours', '+2 days'), 'school_foodies', 'Taco bowl', datetime('now'));

-- One-off appointments & events
INSERT OR REPLACE INTO events (
  id, title, person, date, start_time, end_time, category, location, notes, created_at, updated_at
) VALUES
  ('evt-dentist', 'Dentist Checkup', 'rami', date('now', '-8 hours', '+2 days'), '14:30', '15:15', 'medical', 'UCSF Dental', 'Mommy driving', datetime('now'), datetime('now')),
  ('evt-eye', 'Eye Exam', 'daddy', date('now', '-8 hours', '+4 days'), '10:00', '10:45', 'medical', 'Optometry SF', '', datetime('now'), datetime('now')),
  ('evt-soccer', 'Saturday Scrimmage', 'rami', date('now', '-8 hours', '+5 days'), '09:30', '11:00', 'activity', 'Golden Gate Park', 'Wear blue jersey', datetime('now'), datetime('now'));

INSERT OR REPLACE INTO meta (key, value) VALUES
  ('last_updated_at', strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  ('last_updated_by', 'Sample Seed');
