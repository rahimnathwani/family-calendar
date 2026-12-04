-- Add explicit multi-person support (JSON array of 'rami' | 'daddy' | 'mommy')
ALTER TABLE events ADD COLUMN people TEXT;
ALTER TABLE recurring_rules ADD COLUMN people TEXT;
