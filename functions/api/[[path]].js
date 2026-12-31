const J = (d, s = 200, h = {}) => new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json', ...h } });
const enc = new TextEncoder();
const str = (v, n) => String(v ?? '').trim().slice(0, n);
const int = (v, d, min = 0) => Math.max(min, parseInt(v) || d);
const norm = s => s.toLowerCase().replace(/\s+/g, ' ');
const rnd = n => crypto.getRandomValues(new Uint32Array(1))[0] % n;
class Err extends Error {}
const bad = m => { throw new Err(m); };

async function sign(env, t) {
  const k = await crypto.subtle.importKey('raw', enc.encode(env.SESSION_SECRET || env.ADMIN_PASSWORD), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(t)))].map(b => b.toString(16).padStart(2, '0')).join('');
}
async function isAdmin(req, env) {
  const m = (req.headers.get('cookie') || '').match(/adm=(\d+)\.([a-f0-9]+)/);
  return !!m && +m[1] > Date.now() && (await sign(env, m[1])) === m[2];
}
const hex = u => [...u].map(b => b.toString(16).padStart(2, '0')).join('');
async function hash(pw, salt) {
  const k = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  return hex(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: 100000 }, k, 256)));
}
async function judgeId(req, env) {
  const m = (req.headers.get('cookie') || '').match(/jdg=(\d+)\.(\d+)\.([a-f0-9]+)/);
  return m && +m[2] > Date.now() && (await sign(env, 'j' + m[1] + '.' + m[2])) === m[3] ? +m[1] : 0;
}
// Juri baru bisa menilai mulai hari pelaksanaan (00.00 WIB) cabang tsb, atau hari acara bila jadwal cabang kosong
const startAt = (st, c) => { const d = (c.schedule || st.event_date || '').slice(0, 10); return d ? new Date(d + 'T00:00:00+07:00').getTime() : 0; };
const crit = b => {
  let a = []; try { a = typeof b.criteria === 'string' ? JSON.parse(b.criteria || '[]') : b.criteria; } catch {}
  return JSON.stringify((Array.isArray(a) ? a : []).slice(0, 20).map(x => { const max = Math.min(1000, Math.max(1, +x.max || 100)); return { name: str(x.name, 60), max, min: Math.min(max, Math.max(0, +x.min || 0)) }; }).filter(x => x.name));
};
const parseSet = t => {
  const out = [];
  for (const p of String(t || '').split(',')) { const q = p.trim(), m = q.match(/^(\d+)\s*-\s*(\d+)$/);
    if (m && +m[2] >= +m[1] && +m[2] - +m[1] < 500) for (let i = +m[1]; i <= +m[2]; i++) out.push(String(i)); else if (q) out.push(q); }
  return [...new Set(out)];
};
// Info undian: mode 'all' = satu nomor per sekolah untuk semua cabang; 'competition' = nomor per cabang (cabang aktif dipilih admin)
async function drawInfo(db, st) {
  const isAll = st.number_scope === 'all'; let items = [], comp = null;
  if (isAll) items = await all(db, 'SELECT id,name,draw_no number FROM schools ORDER BY name');
  else {
    comp = (await all(db, 'SELECT id,name FROM competitions WHERE id=?', int(st.draw_comp, 0)))[0];
    if (comp) items = await all(db, 'SELECT s.id,s.name,e.number,e.id entry_id FROM entries e JOIN schools s ON s.id=e.school_id WHERE e.competition_id=? ORDER BY s.name', comp.id);
  }
  const nums = (st.wheel_numbers ? parseSet(st.wheel_numbers).map(Number).filter(Number.isFinite) : Array.from({ length: items.length }, (_, i) => i + 1)).sort((a, b) => a - b);
  const used = new Set(items.filter(i => i.number != null).map(i => i.number));
  return { open: st.draw_open === '1' && (isAll || !!comp), scope: isAll ? 'all' : 'competition', style: ['wheel', 'slot', 'cards'].includes(st.draw_style) ? st.draw_style : 'wheel',
    comp_id: comp ? comp.id : 0, comp_name: comp ? comp.name : '', items, available: nums.filter(n => !used.has(n)) };
}
const WA_RE = /^https:\/\/(chat\.whatsapp\.com|whatsapp\.com\/channel|wa\.me)\//, DRIVE_RE = /^https:\/\/(drive|docs)\.google\.com\//;
const linkOk = (v, re, label) => { v = str(v, 300); if (v && !re.test(v)) bad(label + ' tidak valid.'); return v; };
const ts7 = t => t ? new Date(t + ':00+07:00').getTime() : 0;
const regStatus = st => { const n = Date.now(), a = ts7(st.reg_start), z = ts7(st.reg_end); if (st.open !== '1') return 'closed'; if (a && n < a) return 'soon'; if (z && n > z) return 'ended'; return 'open'; };
// Nilai akhir = jumlah dari rata-rata tiap kriteria (rata-rata hanya dari juri yang menilai kriteria tsb)
const finalTotals = (raw, n) => {
  const m = new Map();
  for (const r of raw) { let e = m.get(r.id); if (!e) m.set(r.id, e = { id: r.id, room: r.room, s: Array.from({ length: n }, () => []) });
    JSON.parse(r.scores).forEach((v, k) => { if (v != null && e.s[k]) e.s[k].push(+v); }); }
  return [...m.values()].map(e => ({ id: e.id, room: e.room, a: Math.round(e.s.reduce((t, l) => t + (l.length ? l.reduce((x, y) => x + y, 0) / l.length : 0), 0) * 100) / 100 })).sort((a, b) => b.a - a.a);
};
const jcrits = j => { try { return JSON.parse(j.crit || '[]'); } catch { return []; } };
const uncovered = (cr, js) => (cr.find(k => !js.some(j => { const a = jcrits(j); return !a.length || a.includes(k.name); })) || {}).name || '';
const jcrit = async (db, cid, v) => {
  const c = (await all(db, 'SELECT criteria FROM competitions WHERE id=?', cid))[0], names = JSON.parse((c && c.criteria) || '[]').map(k => k.name);
  const pick = (Array.isArray(v) ? v : []).map(x => str(x, 60)).filter(x => names.includes(x));
  return JSON.stringify(pick.length === names.length ? [] : pick);
};
const waClean = v => {
  let a = []; try { a = JSON.parse(v); } catch {}
  return JSON.stringify((Array.isArray(a) ? a : []).slice(0, 3).map(w => {
    let p = String(w.phone || '').replace(/\D/g, ''); if (p.startsWith('0')) p = '62' + p.slice(1); else if (p.startsWith('8')) p = '62' + p;
    return { label: str(w.label, 30) || 'Hubungi panitia', phone: p.slice(0, 16), msg: str(w.msg, 200) };
  }).filter(w => w.phone.length >= 9));
};
const planFields = b => [str(b.title, 120) || bad('Nama tahapan wajib diisi.'), str(b.date, 20) || bad('Tanggal wajib diisi.'), str(b.note, 300)];
const settings = async db => Object.fromEntries((await db.prepare('SELECT key,value FROM settings').all()).results.map(r => [r.key, r.value]));
const all = async (db, sql, ...a) => (await db.prepare(sql).bind(...a).all()).results;
async function loadEntries(db, admin) {
  const isAll = (await settings(db)).number_scope === 'all';
  const es = await all(db, `SELECT e.id,e.school_id,s.name school,e.competition_id,c.name competition,c.type,e.coach,e.phone,CASE WHEN ? THEN s.draw_no ELSE e.number END number,e.rank,e.finalist,e.room,e.created_at
    FROM entries e JOIN schools s ON s.id=e.school_id JOIN competitions c ON c.id=e.competition_id ORDER BY e.id`, isAll ? 1 : 0);
  const ms = await all(db, "SELECT id,entry_id,name,nisn,grade,CASE WHEN raport LIKE 'http%' THEN raport ELSE '' END rl,CASE WHEN nisn_ss LIKE 'http%' THEN nisn_ss ELSE '' END nl,(raport LIKE 'data:%') hr,(nisn_ss LIKE 'data:%') hn FROM members ORDER BY id");
  return es.map(e => { if (!admin) delete e.phone; const ml = ms.filter(m => m.entry_id === e.id), r = { ...e, members: ml.map(m => m.name), mgrades: ml.map(m => m.grade) };
    if (admin) r.mdetail = ml.map(m => ({ id: m.id, name: m.name, nisn: m.nisn, grade: m.grade, hr: !!m.hr, hn: !!m.hn, rl: m.rl, nl: m.nl })); return r; });
}
const compFields = b => {
  const indiv = b.type !== 'Beregu', mn = indiv ? 1 : int(b.team_min, 2, 1);
  return [str(b.name, 120) || bad('Nama cabang wajib diisi.'), indiv ? 'Individu' : 'Beregu', str(b.description, 300), mn,
    indiv ? 1 : Math.max(mn, int(b.team_max, mn, 1)), str(b.schedule, 20), b.active ? 1 : 0, crit(b), b.stages == 2 ? 2 : 1, int(b.finalists, 0), linkOk(b.wa_group, WA_RE, 'Link grup WhatsApp cabang'), Math.min(6, int(b.rooms, 1, 1)), b.fin_mode === 'room' ? 'room' : 'overall'];
};

export async function onRequest({ request: req, env, params }) {
  const p = (params.path || []).join('/'), m = req.method, db = env.DB;
  try {
    if (p.startsWith('admin/') && p !== 'admin/login' && !(await isAdmin(req, env))) return J({ error: 'Silakan masuk sebagai admin.' }, 401);

    if (p === 'config') {
      const st = await settings(db); delete st.cert; delete st.cert_bg;
      return J({ settings: st, reg: { status: regStatus(st), start: st.reg_start || '', end: st.reg_end || '' }, draw: await drawInfo(db, st), schools: await all(db, 'SELECT * FROM schools ORDER BY name'),
        competitions: await all(db, 'SELECT * FROM competitions WHERE active=1 ORDER BY id'), entries: await loadEntries(db, false),
        plans: await all(db, 'SELECT * FROM plans ORDER BY date,id') });
    }
    if (p === 'register' && m === 'POST') {
      const b = await req.json(), st = await settings(db);
      const rs = regStatus(st); if (rs !== 'open') bad(rs === 'soon' ? 'Pendaftaran belum dibuka.' : 'Pendaftaran sedang ditutup.');
      const school = (await all(db, 'SELECT * FROM schools WHERE id=?', +b.school_id))[0] || bad('Pilih sekolah terlebih dahulu.');
      const coach = str(b.coach, 80); if (!coach) bad('Nama pembimbing wajib diisi.');
      if (!Array.isArray(b.entries) || !b.entries.length) bad('Pilih minimal satu cabang lomba.');
      const comps = await all(db, 'SELECT * FROM competitions WHERE active=1');
      const taken = new Set((await all(db, 'SELECT competition_id c FROM entries WHERE school_id=?', school.id)).map(r => r.c));
      const used = new Set((await all(db, 'SELECT norm FROM members WHERE school_id=?', school.id)).map(r => r.norm));
      const rows = [], grades = parseSet(st.grades || '1-6'), usedN = new Set((await all(db, "SELECT nisn FROM members WHERE nisn!=''")).map(r => r.nisn));
      for (const e of b.entries) {
        const c = comps.find(x => x.id === +e.competition_id) || bad('Cabang lomba tidak tersedia.');
        if (taken.has(c.id)) bad(`${c.name}: sudah diisi oleh ${school.name}.`);
        taken.add(c.id);
        const mem = (e.members || []).map(x => ({ name: str(x.name, 80), nisn: String(x.nisn || '').replace(/\D/g, ''), grade: str(x.grade, 10), raport: str(x.raport, 300), nss: str(x.nisn_ss, 300) })).filter(x => x.name);
        if (mem.length < c.team_min || mem.length > c.team_max) bad(`${c.name}: jumlah peserta harus ${c.team_min === c.team_max ? c.team_min : c.team_min + '–' + c.team_max} orang.`);
        const seen = new Set();
        for (const x of mem) {
          if (!/^\d{10}$/.test(x.nisn)) bad(`NISN ${x.name} harus 10 digit angka.`);
          if (!grades.includes(x.grade)) bad(`Kelas ${x.name} belum dipilih.`);
          for (const [k, req, lbl] of [['raport', st.req_raport, 'Link PDF rapor'], ['nss', st.req_nisnss, 'Link PDF screenshot NISN']]) {
            if (!x[k]) { if (req === '1') bad(`${lbl} ${x.name} wajib diisi.`); }
            else if (!DRIVE_RE.test(x[k])) bad(`${lbl} ${x.name} harus berupa link Google Drive (https://drive.google.com/…).`);
          }
          if (seen.has(x.nisn)) bad(`NISN ${x.nisn} ganda pada cabang ${c.name}.`);
          seen.add(x.nisn);
          if (st.allow_overlap !== '1') {
            if (used.has(norm(x.name)) || usedN.has(x.nisn)) bad(`${x.name} sudah terdaftar (satu peserta hanya boleh satu cabang).`);
            used.add(norm(x.name)); usedN.add(x.nisn);
          }
        }
        rows.push([c.id, mem]);
      }
      for (const [cid, mem] of rows) {
        let r; try { r = await db.prepare('INSERT INTO entries (school_id,competition_id,coach,phone) VALUES (?,?,?,?)').bind(school.id, cid, coach, str(b.phone, 20)).run(); }
        catch { bad('Cabang tersebut baru saja diisi oleh pihak lain.'); }
        await db.batch(mem.map(x => db.prepare('INSERT INTO members (entry_id,school_id,name,norm,nisn,grade,raport,nisn_ss) VALUES (?,?,?,?,?,?,?,?)').bind(r.meta.last_row_id, school.id, x.name, norm(x.name), x.nisn, x.grade, x.raport, x.nss)));
      }
      return J({ ok: true, school_id: school.id });
    }

    if (p === 'draw' && m === 'POST') {
      const b = await req.json(), st = await settings(db);
      if (st.draw_open !== '1') bad('Undian belum dibuka oleh admin.');
      for (let t = 0; t < 3; t++) {
        const d = await drawInfo(db, st);
        if (d.scope === 'competition' && !d.comp_id) bad('Admin belum memilih cabang yang diundi.');
        const it = d.items.find(x => x.id === +b.school_id) || bad('Sekolah tidak termasuk dalam undian ini.');
        if (it.number != null) bad('Sekolah ini sudah mendapat nomor undian.');
        if (!d.available.length) bad('Nomor undian sudah habis. Hubungi admin.');
        const n = d.available[rnd(d.available.length)];
        try {
          const r = d.scope === 'all' ? await db.prepare('UPDATE schools SET draw_no=? WHERE id=? AND draw_no IS NULL').bind(n, it.id).run()
            : await db.prepare('UPDATE entries SET number=? WHERE id=? AND number IS NULL').bind(n, it.entry_id).run();
          if (r.meta.changes) return J({ number: n, school: it.name });
        } catch {}
      }
      bad('Terjadi bentrokan undian, silakan coba lagi.');
    }

    const mj = p.match(/^juknis\/(\d+)$/);
    if (mj && m === 'GET') {
      const c = (await all(db, 'SELECT juknis FROM competitions WHERE id=? AND active=1', mj[1]))[0];
      if (!c || !c.juknis) return J({ error: 'Juknis belum tersedia.' }, 404);
      const parts = await all(db, 'SELECT data FROM juknis_files WHERE competition_id=? ORDER BY seq', mj[1]);
      return new Response(parts.map(r => r.data).join(''), { headers: { 'content-type': 'text/plain', 'cache-control': 'public, max-age=120' } });
    }

    // ---- Admin ----
    if (p === 'admin/login' && m === 'POST') {
      if (!env.ADMIN_PASSWORD) return J({ error: 'ADMIN_PASSWORD belum diatur di Cloudflare.' }, 500);
      if ((await req.json()).password !== env.ADMIN_PASSWORD) return J({ error: 'Kata sandi salah.' }, 401);
      const exp = String(Date.now() + 12 * 3600e3);
      return J({ ok: true }, 200, { 'set-cookie': `adm=${exp}.${await sign(env, exp)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=43200` });
    }
    if (p === 'admin/logout') return J({ ok: true }, 200, { 'set-cookie': 'adm=; Path=/; Max-Age=0' });
    if (p === 'admin/data') return J({ settings: await settings(db), draw: await drawInfo(db, await settings(db)), schools: await all(db, 'SELECT * FROM schools ORDER BY name'),
      competitions: await all(db, 'SELECT * FROM competitions ORDER BY id'), entries: await loadEntries(db, true),
      plans: await all(db, 'SELECT * FROM plans ORDER BY date,id'),
      judges: await all(db, 'SELECT id,competition_id,name,username,finished,finished2,room,crit FROM judges ORDER BY id'), scores: (await all(db, 'SELECT judge_id,entry_id,stage,scores,total FROM scores')).map(r => ({ ...r, scores: JSON.parse(r.scores) })) });
    if (p === 'admin/settings' && m === 'PUT') {
      const b = await req.json(), lim = { cert: 6000, logos: 900000, wa: 1500, cert_bg: 1500000 };
      if ('cert_bg' in b) { b.cert_bg = String(b.cert_bg || ''); if (b.cert_bg && (!/^data:image\/(jpeg|png);base64,/.test(b.cert_bg) || b.cert_bg.length > 1400000)) bad('Gambar latar piagam tidak valid atau terlalu besar.'); } if ('wa' in b) b.wa = waClean(b.wa);
      if ('wa_group' in b) b.wa_group = linkOk(b.wa_group, WA_RE, 'Link grup WhatsApp');
      if ('drive_link' in b) b.drive_link = linkOk(b.drive_link, DRIVE_RE, 'Link Google Drive');
      await db.batch(['event_name', 'event_sub', 'event_date', 'event_place', 'contact', 'open', 'allow_overlap', 'number_scope', 'cert', 'cert_bg', 'logos', 'wa', 'draw_open', 'draw_comp', 'draw_style', 'wheel_numbers', 'grades', 'req_raport', 'req_nisnss', 'reg_start', 'reg_end', 'drive_link', 'wa_group']
        .filter(k => k in b).map(k => db.prepare('INSERT OR REPLACE INTO settings (key,value) VALUES (?,?)').bind(k, str(b[k], lim[k] || 300))));
      return J({ ok: true });
    }
    if (p === 'admin/schools' && m === 'POST') {
      const names = [...new Set(String((await req.json()).names).split('\n').map(s => str(s, 120)).filter(Boolean))];
      if (names.length) await db.batch(names.map(n => db.prepare('INSERT OR IGNORE INTO schools (name) VALUES (?)').bind(n)));
      return J({ ok: true });
    }
    let x;
    if ((x = p.match(/^admin\/schools\/(\d+)$/))) {
      if (m === 'PUT') await db.prepare('UPDATE schools SET name=? WHERE id=?').bind(str((await req.json()).name, 120) || bad('Nama kosong.'), x[1]).run();
      if (m === 'DELETE') await db.prepare('DELETE FROM schools WHERE id=?').bind(x[1]).run();
      return J({ ok: true });
    }
    if (p === 'admin/competitions' && m === 'POST') {
      await db.prepare('INSERT INTO competitions (name,type,description,team_min,team_max,schedule,active,criteria,stages,finalists,wa_group,rooms,fin_mode) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(...compFields(await req.json())).run();
      return J({ ok: true });
    }
    if ((x = p.match(/^admin\/competitions\/(\d+)$/))) {
      if (m === 'PUT') await db.prepare('UPDATE competitions SET name=?,type=?,description=?,team_min=?,team_max=?,schedule=?,active=?,criteria=?,stages=?,finalists=?,wa_group=?,rooms=?,fin_mode=? WHERE id=?').bind(...compFields(await req.json()), x[1]).run();
      if (m === 'DELETE') await db.prepare('DELETE FROM competitions WHERE id=?').bind(x[1]).run();
      return J({ ok: true });
    }
    if ((x = p.match(/^admin\/entries\/(\d+)$/))) {
      if (m === 'PUT') { const b = await req.json(); if ('rank' in b) await db.prepare('UPDATE entries SET rank=? WHERE id=?').bind(str(b.rank, 30), x[1]).run(); if ('finalist' in b) await db.prepare('UPDATE entries SET finalist=? WHERE id=?').bind(b.finalist ? 1 : 0, x[1]).run();
        if ('room' in b) await db.prepare('UPDATE entries SET room=? WHERE id=?').bind(int(b.room, 0), x[1]).run(); }
      if (m === 'DELETE') await db.prepare('DELETE FROM entries WHERE id=?').bind(x[1]).run();
      return J({ ok: true });
    }
    if (p === 'admin/draw/reset' && m === 'POST') {
      const b = await req.json(), st = await settings(db), sid = int(b.school_id, 0);
      if (st.number_scope === 'all') { if (sid) await db.prepare('UPDATE schools SET draw_no=NULL WHERE id=?').bind(sid).run(); else await db.prepare('UPDATE schools SET draw_no=NULL').run(); }
      else {
        const cid = int(st.draw_comp, 0); if (!cid) bad('Pilih cabang yang sedang diundi.');
        if (sid) await db.prepare('UPDATE entries SET number=NULL WHERE competition_id=? AND school_id=?').bind(cid, sid).run(); else await db.prepare('UPDATE entries SET number=NULL WHERE competition_id=?').bind(cid).run();
      }
      return J({ ok: true });
    }
    if ((x = p.match(/^admin\/member\/(\d+)\/(raport|nisn)$/)) && m === 'GET') {
      const row = (await all(db, `SELECT ${x[2] === 'raport' ? 'raport' : 'nisn_ss'} f FROM members WHERE id=?`, x[1]))[0], mm = String(row ? row.f : '').match(/^data:(image\/[\w+.-]+);base64,(.+)$/);
      if (!mm) return J({ error: 'Berkas tidak ada.' }, 404);
      return new Response(Uint8Array.from(atob(mm[2]), c => c.charCodeAt(0)), { headers: { 'content-type': mm[1], 'cache-control': 'private, max-age=600' } });
    }

    if ((x = p.match(/^admin\/juknis\/(\d+)$/))) {
      if (m === 'PUT') {
        const b = await req.json(), d = String(b.data || '');
        if (!d.startsWith('JVBER')) bad('File harus berupa PDF.');
        if (d.length > 6e6) bad('Ukuran PDF maksimal sekitar 4 MB.');
        await db.prepare('DELETE FROM juknis_files WHERE competition_id=?').bind(x[1]).run();
        const ch = []; for (let i = 0, n = 0; i < d.length; i += 700000, n++) ch.push(db.prepare('INSERT INTO juknis_files (competition_id,seq,data) VALUES (?,?,?)').bind(x[1], n, d.slice(i, i + 700000)));
        await db.batch(ch); await db.prepare('UPDATE competitions SET juknis=? WHERE id=?').bind(str(b.name, 120) || 'juknis.pdf', x[1]).run();
      }
      if (m === 'DELETE') { await db.prepare('DELETE FROM juknis_files WHERE competition_id=?').bind(x[1]).run(); await db.prepare("UPDATE competitions SET juknis='' WHERE id=?").bind(x[1]).run(); }
      return J({ ok: true });
    }
    if ((x = p.match(/^admin\/competitions\/(\d+)\/rooms$/)) && m === 'POST') {
      const c = (await all(db, 'SELECT * FROM competitions WHERE id=?', x[1]))[0] || bad('Cabang tidak ditemukan.'), b = await req.json();
      if (c.stages === 2 && c.cur_stage === 2) bad('Babak penyisihan sudah selesai.');
      const es = await all(db, 'SELECT id FROM entries WHERE competition_id=? ORDER BY id', c.id);
      await db.batch(es.map((e, i) => db.prepare('UPDATE entries SET room=? WHERE id=?').bind(b.action === 'clear' || c.rooms < 2 ? 0 : (i % c.rooms) + 1, e.id)));
      return J({ ok: true, count: es.length });
    }
    if ((x = p.match(/^admin\/competitions\/(\d+)\/(finalists|stage)$/)) && m === 'POST') {
      const cid = +x[1], b = await req.json(), c = (await all(db, 'SELECT * FROM competitions WHERE id=?', cid))[0] || bad('Cabang tidak ditemukan.');
      if (c.stages !== 2) bad('Cabang ini tidak memakai sistem penyisihan.');
      const js = await all(db, 'SELECT * FROM judges WHERE competition_id=?', cid);
      if (x[2] === 'finalists') {
        if (c.cur_stage !== 1) bad('Babak final sudah dimulai.');
        if (!js.length || js.some(j => !j.finished)) bad('Semua juri harus menyelesaikan penilaian penyisihan lebih dulu.');
        const n = int(b.n, c.finalists, 1);
        const crl = JSON.parse(c.criteria || '[]'), unc = uncovered(crl, js); if (unc) bad(`Kriteria "${unc}" belum ditugaskan ke juri mana pun.`);
        const rows = finalTotals(await all(db, 'SELECT e.id, e.room, s.scores FROM entries e JOIN scores s ON s.entry_id=e.id AND s.stage=1 WHERE e.competition_id=?', cid), crl.length);
        if (!rows.length) bad('Belum ada nilai penyisihan.');
        const byRoom = c.fin_mode === 'room' && c.rooms > 1;
        if (byRoom && rows.some(r => !r.room)) bad('Masih ada peserta yang belum ditetapkan ruangannya.');
        const top = l => { if (!l.length) return []; const cut = l[Math.min(n, l.length) - 1].a; return l.filter(r => r.a >= cut).map(r => r.id); };
        const chosen = byRoom ? [...new Set(rows.map(r => r.room))].flatMap(rm => top(rows.filter(r => r.room === rm))) : top(rows);
        await db.prepare('UPDATE entries SET finalist=0 WHERE competition_id=?').bind(cid).run();
        await db.batch(chosen.map(id => db.prepare('UPDATE entries SET finalist=1 WHERE id=?').bind(id)));
        return J({ ok: true, count: chosen.length });
      }
      if (b.action === 'start_final') {
        if (c.cur_stage !== 1) bad('Babak final sudah dimulai.');
        if (!js.length || js.some(j => !j.finished)) bad('Semua juri harus menyelesaikan penilaian penyisihan lebih dulu.');
        if (!(await all(db, 'SELECT COUNT(*) n FROM entries WHERE competition_id=? AND finalist=1', cid))[0].n) bad('Tetapkan finalis terlebih dahulu.');
        await db.prepare('UPDATE competitions SET cur_stage=2 WHERE id=?').bind(cid).run();
        await db.prepare('UPDATE judges SET finished2=0 WHERE competition_id=?').bind(cid).run();
      } else if (b.action === 'back_prelim') await db.prepare('UPDATE competitions SET cur_stage=1 WHERE id=?').bind(cid).run();
      else bad('Aksi tidak dikenal.');
      return J({ ok: true });
    }

    // ---- Admin: tahapan rencana ----
    if (p === 'admin/plans' && m === 'POST') { await db.prepare('INSERT INTO plans (title,date,note) VALUES (?,?,?)').bind(...planFields(await req.json())).run(); return J({ ok: true }); }
    if ((x = p.match(/^admin\/plans\/(\d+)$/))) {
      if (m === 'PUT') await db.prepare('UPDATE plans SET title=?,date=?,note=? WHERE id=?').bind(...planFields(await req.json()), x[1]).run();
      if (m === 'DELETE') await db.prepare('DELETE FROM plans WHERE id=?').bind(x[1]).run();
      return J({ ok: true });
    }

    // ---- Admin: juri ----
    if (p === 'admin/judges' && m === 'POST') {
      const b = await req.json(), un = str(b.username, 30).toLowerCase(), pw = String(b.password || '');
      if (!(await all(db, 'SELECT id FROM competitions WHERE id=?', +b.competition_id)).length) bad('Pilih cabang lomba.');
      if (!str(b.name, 80)) bad('Nama juri wajib diisi.');
      if (!/^[a-z0-9._-]{3,30}$/.test(un)) bad('Username 3–30 karakter (huruf, angka, titik, strip).');
      if (pw.length < 4) bad('Kata sandi minimal 4 karakter.');
      const salt = hex(crypto.getRandomValues(new Uint8Array(12)));
      try { await db.prepare('INSERT INTO judges (competition_id,name,username,salt,pass,room,crit) VALUES (?,?,?,?,?,?,?)').bind(+b.competition_id, str(b.name, 80), un, salt, await hash(pw, salt), int(b.room, 0), await jcrit(db, +b.competition_id, b.crit)).run(); }
      catch { bad('Username sudah dipakai.'); }
      return J({ ok: true });
    }
    if ((x = p.match(/^admin\/judges\/(\d+)(\/reopen)?$/))) {
      if (x[2] && m === 'POST') await db.prepare('UPDATE judges SET finished=CASE WHEN (SELECT stages=1 OR cur_stage=1 FROM competitions WHERE id=competition_id) THEN 0 ELSE finished END, finished2=CASE WHEN (SELECT stages=2 AND cur_stage=2 FROM competitions WHERE id=competition_id) THEN 0 ELSE finished2 END WHERE id=?').bind(x[1]).run();
      else if (m === 'PUT') {
        const b = await req.json(), un = str(b.username, 30).toLowerCase();
        if (!/^[a-z0-9._-]{3,30}$/.test(un) || !str(b.name, 80)) bad('Nama atau username tidak valid.');
        try { await db.prepare('UPDATE judges SET competition_id=?,name=?,username=?,room=?,crit=? WHERE id=?').bind(+b.competition_id, str(b.name, 80), un, int(b.room, 0), await jcrit(db, +b.competition_id, b.crit), x[1]).run(); } catch { bad('Username sudah dipakai.'); }
        if (b.password) { if (String(b.password).length < 4) bad('Kata sandi minimal 4 karakter.'); const salt = hex(crypto.getRandomValues(new Uint8Array(12)));
          await db.prepare('UPDATE judges SET salt=?,pass=? WHERE id=?').bind(salt, await hash(String(b.password), salt), x[1]).run(); }
      } else if (m === 'DELETE') await db.prepare('DELETE FROM judges WHERE id=?').bind(x[1]).run();
      return J({ ok: true });
    }

    // ---- Juri ----
    if (p === 'judge/login' && m === 'POST') {
      const b = await req.json(), j = (await all(db, 'SELECT * FROM judges WHERE username=?', str(b.username, 30).toLowerCase()))[0];
      if (!j || (await hash(String(b.password || ''), j.salt)) !== j.pass) return J({ error: 'Username atau kata sandi salah.' }, 401);
      const exp = String(Date.now() + 12 * 3600e3);
      return J({ ok: true }, 200, { 'set-cookie': `jdg=${j.id}.${exp}.${await sign(env, 'j' + j.id + '.' + exp)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=43200` });
    }
    if (p === 'judge/logout') return J({ ok: true }, 200, { 'set-cookie': 'jdg=; Path=/; Max-Age=0' });
    if (p.startsWith('judge/')) {
      const jid = await judgeId(req, env), j = jid && (await all(db, 'SELECT * FROM judges WHERE id=?', jid))[0];
      if (!j) return J({ error: 'Silakan masuk sebagai juri.' }, 401);
      const c = (await all(db, 'SELECT * FROM competitions WHERE id=?', j.competition_id))[0], st = await settings(db), t0 = startAt(st, c), started = Date.now() >= t0;
      const crAll = JSON.parse(c.criteria || '[]'), jcn = jcrits(j), idx = crAll.map((_, i) => i).filter(i => !jcn.length || jcn.includes(crAll[i].name)), cr = idx.map(i => crAll[i]), stage = c.stages === 2 ? c.cur_stage : 1, fin = !!(stage === 2 ? j.finished2 : j.finished);
      if (p === 'judge/data') {
        const sc = Object.fromEntries((await all(db, 'SELECT entry_id,scores FROM scores WHERE judge_id=? AND stage=?', jid, stage)).map(r => { const a = JSON.parse(r.scores), mm = idx.map(i => a[i] ?? null); return [r.entry_id, mm.every(v => v == null) ? null : mm]; }));
        const ce = (await loadEntries(db, false)).filter(e => e.competition_id === c.id);
        const entries = ce.filter(e => stage === 1 ? (!j.room || e.room === j.room) : e.finalist).map(e => ({ id: e.id, school: e.school, number: e.number, members: e.members, scores: sc[e.id] || null }));
        entries.sort((a, b) => (a.number ?? 1e9) - (b.number ?? 1e9) || a.school.localeCompare(b.school));
        return J({ judge: { name: j.name, finished: fin, room: j.room }, competition: { name: c.name, type: c.type, schedule: c.schedule, criteria: cr, all_criteria: crAll.length, stages: c.stages, stage, rooms: c.rooms }, started, start_at: new Date(t0 + 7 * 3600e3).toISOString().slice(0, 10), entries, event: st.event_name, ev: { name: st.event_name, sub: st.event_sub, date: st.event_date, place: st.event_place, logos: st.logos }, reg_status: regStatus(st),
          attendance: ce.map(e => ({ school: e.school, number: e.number, room: e.room, members: e.members })) });
      }
      if (p === 'judge/scores' && m === 'PUT') {
        if (!started) bad('Penilaian baru dapat diisi mulai hari pelaksanaan lomba.');
        if (fin) bad('Penilaian sudah diselesaikan dan dikunci. Hubungi admin untuk membuka kunci.');
        if (!cr.length) bad('Kriteria penilaian belum diatur admin.');
        const ids = new Set((await all(db, 'SELECT id FROM entries WHERE competition_id=? AND (CASE WHEN ?=1 THEN (?=0 OR room=?) ELSE finalist=1 END)', c.id, stage, j.room || 0, j.room || 0)).map(r => r.id)), rows = (await req.json()).rows || [], st2 = [];
        for (const r of rows) {
          if (!ids.has(+r.entry_id)) bad('Peserta tidak termasuk cabang Anda.');
          const v = (r.scores || []).map(Number);
          if (v.length !== cr.length || v.some((n, i) => !Number.isFinite(n) || n < (cr[i].min || 0) || n > cr[i].max)) bad(`Nilai harus angka dalam batas tiap kriteria (${cr.map(k => k.name + ' ' + (k.min || 0) + '–' + k.max).join(', ')}).`);
          st2.push(db.prepare('INSERT OR REPLACE INTO scores (judge_id,entry_id,stage,scores,total) VALUES (?,?,?,?,?)').bind(jid, +r.entry_id, stage, JSON.stringify(crAll.map((_, g) => { const k = idx.indexOf(g); return k < 0 ? null : v[k]; })), Math.round(v.reduce((a, b) => a + b, 0) * 100) / 100));
        }
        if (st2.length) await db.batch(st2);
        return J({ ok: true, saved: st2.length });
      }
      if (p === 'judge/finish' && m === 'POST') {
        if (!started) bad('Penilaian belum dibuka.');
        const tot = (await all(db, 'SELECT COUNT(*) n FROM entries WHERE competition_id=? AND (CASE WHEN ?=1 THEN (?=0 OR room=?) ELSE finalist=1 END)', c.id, stage, j.room || 0, j.room || 0))[0].n, got = (await all(db, 'SELECT COUNT(*) n FROM scores WHERE judge_id=? AND stage=?', jid, stage))[0].n;
        if (!tot) bad('Belum ada peserta pada cabang ini.');
        if (got < tot) bad(`Masih ada ${tot - got} peserta yang belum dinilai.`);
        await db.prepare(`UPDATE judges SET ${stage === 2 ? 'finished2' : 'finished'}=1 WHERE id=?`).bind(jid).run();
        return J({ ok: true });
      }
    }
    return J({ error: 'Tidak ditemukan.' }, 404);
  } catch (e) {
    return J({ error: e instanceof Err ? e.message : 'Kesalahan server: ' + e.message }, e instanceof Err ? 400 : 500);
  }
}
