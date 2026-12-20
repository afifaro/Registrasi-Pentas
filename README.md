# Aplikasi Pendaftaran Lomba Antar Sekolah (v2)

Cloudflare Pages + Functions + D1. Tanpa build step.

**Alur**
- Admin (`/admin.html`): atur acara, tambah sekolah, tambah cabang lomba (Individu/Beregu, jumlah anggota, jadwal), undian nomor peserta, isi peringkat, cetak piagam, ekspor CSV.
- Pembimbing (`/`): pilih sekolah (dari daftar admin), isi nama pembimbing, pilih cabang dari dropdown, isi nama peserta. Satu sekolah hanya bisa mengisi satu entri per cabang; peserta tidak boleh merangkap (bisa diubah admin di Pengaturan).
- Juri (`/judge.html`): akun juri per cabang dibuat admin (tab Juri & nilai). Kriteria nilai diatur admin di form cabang. Juri baru bisa menilai mulai Hari H cabang tersebut (tanggal jadwal cabang, atau tanggal acara jika jadwal kosong), memasukkan nilai manual atau mengunggah template Excel/CSV, lalu menekan Selesai untuk mengunci. Piagam baru bisa dicetak admin setelah semua juri cabang itu selesai; peringkat dapat ditetapkan otomatis dari rata-rata nilai.
- Tahapan rencana (tab Rencana) tampil di beranda sebagai linimasa dengan hitung mundur kecil. Tombol WhatsApp 0–3 buah diatur di Pengaturan.
- Undian di beranda: admin membuka izin undian dan memilih tampilan (cakram, slot, kartu), angka cakram, serta mode (satu nomor per sekolah untuk semua cabang, atau per cabang). Sekolah memutar sendiri lewat tombol bernama sekolahnya; nomor yang sudah keluar tidak muncul lagi.
- Data peserta: NISN, kelas (pilihan diatur admin), foto rapor dan screenshot NISN (wajib/opsional diatur admin); berkas dikompres di browser dan disimpan di D1, hanya admin yang dapat melihatnya.
- v6: kriteria nilai punya batas minimum dan maksimum; cabang bisa memakai sistem penyisihan + final (juara hanya dari finalis); juknis PDF per cabang diunggah admin dan dapat diunduh publik kapan saja; jadwal buka/tutup pendaftaran; link folder Google Drive dan grup WhatsApp diatur admin (peserta diarahkan ke grup setelah mendaftar).
- Beranda: hitung mundur acara dan tiap cabang, statistik, daftar peserta, rekap nomor peserta, unduh bukti PDF per sekolah.

## Deploy via GitHub
1. Upload semua file ke repositori GitHub.
2. `npm install`, `npx wrangler login`, lalu `npx wrangler d1 create lomba-db`. Salin `database_id` ke `wrangler.toml`, commit dan push.
3. `npm run db:remote`. Jika database sudah berisi data versi 2, jalankan `npx wrangler d1 execute lomba-db --remote --file=migrasi-v2-ke-v3.sql` (sekali saja) sebagai ganti schema (atau tempel `schema.sql` di Dashboard, D1, Console). Jika memakai versi 1, jalankan dulu 3 baris DROP TABLE di bagian atas `schema.sql`.
4. Dashboard Cloudflare, Workers & Pages, Create, Pages, Connect to Git. Build command kosong, output directory `public`.
5. Settings, Variables and Secrets: tambahkan `ADMIN_PASSWORD` dan `SESSION_SECRET`. Pastikan binding D1 `DB` mengarah ke `lomba-db`.
6. Retry deployment.

Migrasi dari versi sebelumnya (database sudah berisi data): jalankan file migrasi berurutan satu kali saja, misalnya `migrasi-v5-ke-v6.sql` untuk v5.

Uji lokal: `npm install && npm run db:local && npm run dev` (admin: `admin123`).
