-- Jalankan SEKALI di D1 Console jika database v6 sudah berisi data.
ALTER TABLE competitions ADD COLUMN rooms INTEGER DEFAULT 1;
ALTER TABLE competitions ADD COLUMN fin_mode TEXT DEFAULT 'overall';
ALTER TABLE entries ADD COLUMN room INTEGER DEFAULT 0;
ALTER TABLE judges ADD COLUMN room INTEGER DEFAULT 0;
