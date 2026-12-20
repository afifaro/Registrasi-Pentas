-- Jalankan SEKALI di D1 Console jika database v5 sudah berisi data.
ALTER TABLE competitions ADD COLUMN stages INTEGER DEFAULT 1;
ALTER TABLE competitions ADD COLUMN finalists INTEGER DEFAULT 0;
ALTER TABLE competitions ADD COLUMN cur_stage INTEGER DEFAULT 1;
ALTER TABLE competitions ADD COLUMN juknis TEXT DEFAULT '';
ALTER TABLE competitions ADD COLUMN wa_group TEXT DEFAULT '';
ALTER TABLE entries ADD COLUMN finalist INTEGER DEFAULT 0;
ALTER TABLE judges ADD COLUMN finished2 INTEGER DEFAULT 0;
CREATE TABLE scores_new (
  judge_id INTEGER NOT NULL REFERENCES judges(id) ON DELETE CASCADE,
  entry_id INTEGER NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
  stage INTEGER NOT NULL DEFAULT 1, scores TEXT NOT NULL, total REAL NOT NULL, PRIMARY KEY (judge_id, entry_id, stage));
INSERT INTO scores_new (judge_id,entry_id,stage,scores,total) SELECT judge_id,entry_id,1,scores,total FROM scores;
DROP TABLE scores;
ALTER TABLE scores_new RENAME TO scores;

CREATE TABLE IF NOT EXISTS juknis_files (
  competition_id INTEGER NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (competition_id, seq));
INSERT OR IGNORE INTO settings VALUES ('reg_start',''),('reg_end',''),('drive_link',''),('wa_group','');
