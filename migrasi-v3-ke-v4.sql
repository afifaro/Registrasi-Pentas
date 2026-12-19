-- Jalankan SEKALI di D1 Console jika database v3 sudah terisi.

CREATE TABLE IF NOT EXISTS plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, date TEXT NOT NULL, note TEXT DEFAULT '');
INSERT OR IGNORE INTO settings VALUES ('wa','[]');
