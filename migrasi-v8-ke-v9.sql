-- Jalankan SEKALI di D1 Console jika database sudah berisi data.
ALTER TABLE judges ADD COLUMN crit TEXT DEFAULT '[]';
