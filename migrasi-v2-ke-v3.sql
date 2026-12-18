-- Jalankan SEKALI jika database sudah berisi data versi 2 (data tidak hilang).
ALTER TABLE competitions ADD COLUMN criteria TEXT DEFAULT '[]';
CREATE TABLE IF NOT EXISTS judges (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  competition_id INTEGER NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  name TEXT NOT NULL, username TEXT NOT NULL UNIQUE, salt TEXT NOT NULL, pass TEXT NOT NULL, finished INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS scores (
  judge_id INTEGER NOT NULL REFERENCES judges(id) ON DELETE CASCADE,
  entry_id INTEGER NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
  scores TEXT NOT NULL, total REAL NOT NULL, PRIMARY KEY (judge_id, entry_id));
