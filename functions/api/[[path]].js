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
const settings = async db => Object.fromEntries((await db.prepare('SELECT key,value FROM settings').all()).results.map(r => [r.key, r.value]));
const all = async (db, sql, ...a) => (await db.prepare(sql).bind(...a).all()).results;
async function loadEntries(db, admin) {
  const es = await all(db, `SELECT e.id,e.school_id,s.name school,e.competition_id,c.name competition,c.type,e.coach,e.phone,e.number,e.rank,e.created_at
    FROM entries e JOIN schools s ON s.id=e.school_id JOIN competitions c ON c.id=e.competition_id ORDER BY e.id`);
  const ms = await all(db, 'SELECT entry_id,name FROM members ORDER BY id');
  return es.map(e => { if (!admin) delete e.phone; return { ...e, members: ms.filter(m => m.entry_id === e.id).map(m => m.name) }; });
}
const compFields = b => {
  const indiv = b.type !== 'Beregu', mn = indiv ? 1 : int(b.team_min, 2, 1);
  return [str(b.name, 120) || bad('Nama cabang wajib diisi.'), indiv ? 'Individu' : 'Beregu', str(b.description, 300), mn,
    indiv ? 1 : Math.max(mn, int(b.team_max, mn, 1)), str(b.schedule, 20), b.active ? 1 : 0];
};

export async function onRequest({ request: req, env, params }) {
  const p = (params.path || []).join('/'), m = req.method, db = env.DB;
  try {
    if (p.startsWith('admin/') && p !== 'admin/login' && !(await isAdmin(req, env))) return J({ error: 'Silakan masuk sebagai admin.' }, 401);

    if (p === 'config') {
      const st = await settings(db); delete st.cert;
      return J({ settings: st, schools: await all(db, 'SELECT * FROM schools ORDER BY name'),
        competitions: await all(db, 'SELECT * FROM competitions WHERE active=1 ORDER BY id'), entries: await loadEntries(db, false) });
    }
    if (p === 'register' && m === 'POST') {
      const b = await req.json(), st = await settings(db);
      if (st.open !== '1') bad('Pendaftaran sedang ditutup.');
      const school = (await all(db, 'SELECT * FROM schools WHERE id=?', +b.school_id))[0] || bad('Pilih sekolah terlebih dahulu.');
      const coach = str(b.coach, 80); if (!coach) bad('Nama pembimbing wajib diisi.');
      if (!Array.isArray(b.entries) || !b.entries.length) bad('Pilih minimal satu cabang lomba.');
      const comps = await all(db, 'SELECT * FROM competitions WHERE active=1');
      const taken = new Set((await all(db, 'SELECT competition_id c FROM entries WHERE school_id=?', school.id)).map(r => r.c));
      const used = new Set((await all(db, 'SELECT norm FROM members WHERE school_id=?', school.id)).map(r => r.norm));
      const rows = [];
      for (const e of b.entries) {
        const c = comps.find(x => x.id === +e.competition_id) || bad('Cabang lomba tidak tersedia.');
        if (taken.has(c.id)) bad(`${c.name}: sudah diisi oleh ${school.name}.`);
        taken.add(c.id);
        const mem = (e.members || []).map(x => str(x, 80)).filter(Boolean);
        if (mem.length < c.team_min || mem.length > c.team_max) bad(`${c.name}: jumlah peserta harus ${c.team_min === c.team_max ? c.team_min : c.team_min + '–' + c.team_max} orang.`);
        for (const n of mem) {
          if (st.allow_overlap !== '1' && used.has(norm(n))) bad(`${n} sudah terdaftar (satu peserta hanya boleh satu cabang).`);
          used.add(norm(n));
        }
        rows.push([c.id, mem]);
      }
      for (const [cid, mem] of rows) {
        let r; try { r = await db.prepare('INSERT INTO entries (school_id,competition_id,coach,phone) VALUES (?,?,?,?)').bind(school.id, cid, coach, str(b.phone, 20)).run(); }
        catch { bad('Cabang tersebut baru saja diisi oleh pihak lain.'); }
        await db.batch(mem.map(n => db.prepare('INSERT INTO members (entry_id,school_id,name,norm) VALUES (?,?,?,?)').bind(r.meta.last_row_id, school.id, n, norm(n))));
      }
      return J({ ok: true, school_id: school.id });
    }

    // ---- Admin ----
    if (p === 'admin/login' && m === 'POST') {
      if (!env.ADMIN_PASSWORD) return J({ error: 'ADMIN_PASSWORD belum diatur di Cloudflare.' }, 500);
      if ((await req.json()).password !== env.ADMIN_PASSWORD) return J({ error: 'Kata sandi salah.' }, 401);
      const exp = String(Date.now() + 12 * 3600e3);
      return J({ ok: true }, 200, { 'set-cookie': `adm=${exp}.${await sign(env, exp)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=43200` });
    }
    if (p === 'admin/logout') return J({ ok: true }, 200, { 'set-cookie': 'adm=; Path=/; Max-Age=0' });
    if (p === 'admin/data') return J({ settings: await settings(db), schools: await all(db, 'SELECT * FROM schools ORDER BY name'),
      competitions: await all(db, 'SELECT * FROM competitions ORDER BY id'), entries: await loadEntries(db, true) });
    if (p === 'admin/settings' && m === 'PUT') {
      const b = await req.json(), lim = { cert: 6000, logos: 900000 };
      await db.batch(['event_name', 'event_sub', 'event_date', 'event_place', 'contact', 'open', 'allow_overlap', 'number_scope', 'cert', 'logos']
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
      await db.prepare('INSERT INTO competitions (name,type,description,team_min,team_max,schedule,active) VALUES (?,?,?,?,?,?,?)').bind(...compFields(await req.json())).run();
      return J({ ok: true });
    }
    if ((x = p.match(/^admin\/competitions\/(\d+)$/))) {
      if (m === 'PUT') await db.prepare('UPDATE competitions SET name=?,type=?,description=?,team_min=?,team_max=?,schedule=?,active=? WHERE id=?').bind(...compFields(await req.json()), x[1]).run();
      if (m === 'DELETE') await db.prepare('DELETE FROM competitions WHERE id=?').bind(x[1]).run();
      return J({ ok: true });
    }
    if ((x = p.match(/^admin\/entries\/(\d+)$/))) {
      if (m === 'PUT') await db.prepare('UPDATE entries SET rank=? WHERE id=?').bind(str((await req.json()).rank, 30), x[1]).run();
      if (m === 'DELETE') await db.prepare('DELETE FROM entries WHERE id=?').bind(x[1]).run();
      return J({ ok: true });
    }
    if ((p === 'admin/draw' || p === 'admin/draw/reset') && m === 'POST') {
      const b = await req.json(), st = await settings(db), cid = st.number_scope === 'all' ? 0 : int(b.competition_id, 0);
      if (st.number_scope !== 'all' && !cid) bad('Pilih cabang lomba.');
      const cond = cid ? 'e.competition_id=' + cid : '1=1';
      if (p.endsWith('reset')) { await db.prepare(`UPDATE entries SET number=NULL WHERE id IN (SELECT e.id FROM entries e WHERE ${cond})`).run(); return J({ ok: true }); }
      const pool = await all(db, `SELECT e.id,s.name school,c.name competition FROM entries e JOIN schools s ON s.id=e.school_id JOIN competitions c ON c.id=e.competition_id WHERE e.number IS NULL AND ${cond}`);
      if (!pool.length) bad('Semua peserta pada cakupan ini sudah mendapat nomor.');
      const w = pool[rnd(pool.length)];
      const mx = (await all(db, `SELECT COALESCE(MAX(e.number),0) n FROM entries e WHERE ${cond}`))[0].n + 1;
      await db.prepare('UPDATE entries SET number=? WHERE id=?').bind(mx, w.id).run();
      const mem = await all(db, 'SELECT name FROM members WHERE entry_id=?', w.id);
      return J({ number: mx, school: w.school, competition: w.competition, members: mem.map(r => r.name), pool: pool.map(r => r.school), left: pool.length - 1 });
    }
    return J({ error: 'Tidak ditemukan.' }, 404);
  } catch (e) {
    return J({ error: e instanceof Err ? e.message : 'Kesalahan server: ' + e.message }, e instanceof Err ? 400 : 500);
  }
}
