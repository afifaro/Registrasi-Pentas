-- Jalankan SEKALI di D1 Console jika database v4 sudah berisi data.
ALTER TABLE schools ADD COLUMN draw_no INTEGER;
ALTER TABLE members ADD COLUMN nisn TEXT DEFAULT '';
ALTER TABLE members ADD COLUMN grade TEXT DEFAULT '';
ALTER TABLE members ADD COLUMN raport TEXT DEFAULT '';
ALTER TABLE members ADD COLUMN nisn_ss TEXT DEFAULT '';
INSERT OR IGNORE INTO settings VALUES ('draw_open','0'),('draw_comp',''),('draw_style','wheel'),('wheel_numbers',''),('grades','1-6'),('req_raport','0'),('req_nisnss','0');
CREATE UNIQUE INDEX IF NOT EXISTS ux_school_no ON schools(draw_no);
CREATE UNIQUE INDEX IF NOT EXISTS ux_entry_no ON entries(competition_id, number);
