-- Versi 2. Jika sebelumnya memakai versi 1, jalankan dulu:
-- DROP TABLE IF EXISTS entries; DROP TABLE IF EXISTS registrations; DROP TABLE IF EXISTS competitions;
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
INSERT OR IGNORE INTO settings VALUES
 ('event_name','PENTAS PAI Tingkat SD Kecamatan Nagreg'),
 ('event_sub','Pekan Keterampilan dan Seni Pendidikan Agama Islam'),
 ('event_date','2026-05-18T07:30'),('event_place','Kecamatan Nagreg'),
 ('contact','Panitia: 08xx-xxxx-xxxx'),('open','1'),
 ('allow_overlap','0'),('number_scope','competition'),('cert',''),('logos','[]');

CREATE TABLE IF NOT EXISTS schools (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE, draw_no INTEGER);
CREATE TABLE IF NOT EXISTS competitions (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL,
  type TEXT DEFAULT 'Individu', description TEXT DEFAULT '',
  team_min INTEGER DEFAULT 1, team_max INTEGER DEFAULT 1,
  schedule TEXT DEFAULT '', active INTEGER DEFAULT 1, criteria TEXT DEFAULT '[]',
  stages INTEGER DEFAULT 1, finalists INTEGER DEFAULT 0, cur_stage INTEGER DEFAULT 1, juknis TEXT DEFAULT '', wa_group TEXT DEFAULT '', rooms INTEGER DEFAULT 1, fin_mode TEXT DEFAULT 'overall');
INSERT INTO competitions (name,type,team_min,team_max,schedule) VALUES
 ('Musabaqah Tilawatil Qur''an Putra','Individu',1,1,'2026-05-18T08:00'),
 ('Musabaqah Tilawatil Qur''an Putri','Individu',1,1,'2026-05-18T09:00'),
 ('Cerdas Cermat PAI','Beregu',3,3,'2026-05-18T10:30');
CREATE TABLE IF NOT EXISTS entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  competition_id INTEGER NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  coach TEXT NOT NULL, phone TEXT DEFAULT '', number INTEGER, rank TEXT DEFAULT '', finalist INTEGER DEFAULT 0, room INTEGER DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (school_id, competition_id));
CREATE TABLE IF NOT EXISTS members (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  entry_id INTEGER NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
  school_id INTEGER NOT NULL, name TEXT NOT NULL, norm TEXT NOT NULL,
  nisn TEXT DEFAULT '', grade TEXT DEFAULT '', raport TEXT DEFAULT '', nisn_ss TEXT DEFAULT '');

CREATE TABLE IF NOT EXISTS judges (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  competition_id INTEGER NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  name TEXT NOT NULL, username TEXT NOT NULL UNIQUE, salt TEXT NOT NULL, pass TEXT NOT NULL, finished INTEGER DEFAULT 0, finished2 INTEGER DEFAULT 0, room INTEGER DEFAULT 0, crit TEXT DEFAULT '[]');
CREATE TABLE IF NOT EXISTS scores (
  judge_id INTEGER NOT NULL REFERENCES judges(id) ON DELETE CASCADE,
  entry_id INTEGER NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
  stage INTEGER NOT NULL DEFAULT 1, scores TEXT NOT NULL, total REAL NOT NULL, PRIMARY KEY (judge_id, entry_id, stage));

CREATE TABLE IF NOT EXISTS plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, date TEXT NOT NULL, note TEXT DEFAULT '');
INSERT OR IGNORE INTO settings VALUES ('wa','[]');
INSERT INTO plans (title,date,note) VALUES
 ('Musyawarah Progres PENTAS','2027-01-10T09:00','Evaluasi persiapan panitia dan sekolah.'),
 ('Musyawarah Sosialisasi PENTAS','2027-02-07T09:00','Sosialisasi juknis dan jadwal lomba.'),
 ('Technical Meeting','2027-03-06T09:00','Pengundian dan pembagian teknis lomba.');
INSERT OR IGNORE INTO settings VALUES ('draw_open','0'),('draw_comp',''),('draw_style','wheel'),('wheel_numbers',''),('grades','1-6'),('req_raport','0'),('req_nisnss','0');
CREATE UNIQUE INDEX IF NOT EXISTS ux_school_no ON schools(draw_no);
CREATE UNIQUE INDEX IF NOT EXISTS ux_entry_no ON entries(competition_id, number);

CREATE TABLE IF NOT EXISTS juknis_files (
  competition_id INTEGER NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (competition_id, seq));
INSERT OR IGNORE INTO settings VALUES ('reg_start',''),('reg_end',''),('drive_link',''),('wa_group','');
