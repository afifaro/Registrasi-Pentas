const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
async function api(url, method = 'GET', body) {
  const r = await fetch('/api/' + url, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(d.error || 'Terjadi kesalahan.'); e.status = r.status; throw e; }
  return d;
}
const ts = s => s ? new Date(s + ':00+07:00').getTime() : 0; // waktu input = WIB
const fmtDate = s => s ? new Date(ts(s)).toLocaleString('id-ID', { dateStyle: 'full', timeStyle: 'short', timeZone: 'Asia/Jakarta' }) + ' WIB' : '';
function cdText(t) {
  const d = t - Date.now(); if (!t) return ''; if (d <= 0) return 'Sudah dimulai';
  const s = Math.floor(d / 1000);
  return `${Math.floor(s / 86400)} hari ${Math.floor(s % 86400 / 3600)} jam ${Math.floor(s % 3600 / 60)} menit ${s % 60} detik`;
}
const typeLabel = c => c.type === 'Beregu' ? `Beregu (${c.team_min === c.team_max ? c.team_min : c.team_min + '–' + c.team_max} orang)` : 'Individu';
// Bukti pendaftaran satu sekolah (PDF)
function downloadProof(school, entries, st) {
  const { jsPDF } = window.jspdf, doc = new jsPDF(), L = 18, R = 192; let y = 22;
  const need = h => { if (y + h > 275) { doc.addPage(); y = 20; } };
  doc.setFont('helvetica', 'bold').setFontSize(11).text(doc.splitTextToSize((st.event_name || '').toUpperCase(), 170), 105, y, { align: 'center' });
  y += 11; doc.setFontSize(16).text('BUKTI PENDAFTARAN', 105, y, { align: 'center' });
  y += 5; doc.setLineWidth(.6).line(L, y, R, y); y += 9; doc.setFontSize(11);
  doc.text('Sekolah', L, y); doc.setFont('helvetica', 'normal').text(': ' + school, L + 28, y); y += 6;
  doc.setFont('helvetica', 'bold').text('Dicetak', L, y); doc.setFont('helvetica', 'normal').text(': ' + new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }), L + 28, y); y += 10;
  entries.forEach((e, i) => {
    need(16 + e.members.length * 5.5);
    doc.setFont('helvetica', 'bold').text(`${i + 1}. ${e.competition} (${e.type})${e.number ? '  -  No. Peserta ' + e.number : ''}`, L, y); y += 5.5;
    doc.setFont('helvetica', 'normal').setFontSize(10).text('Pembimbing: ' + e.coach, L + 6, y); y += 5.5; doc.setFontSize(11);
    e.members.forEach((n, j) => { doc.text(`${j + 1}. ${n}${e.mgrades && e.mgrades[j] ? ' (Kelas ' + e.mgrades[j] + ')' : ''}`, L + 8, y); y += 5.5; }); y += 3;
  });
  need(40); y += 6; doc.setFontSize(10).text(doc.splitTextToSize('Simpan bukti ini dan tunjukkan kepada panitia saat daftar ulang. ' + (st.contact || ''), 170), L, y);
  doc.save('Bukti-' + school.replace(/[^\w]+/g, '_') + '.pdf');
}

// "1-5" atau "1,2,5-7" menjadi daftar
function parseSet(t) {
  const out = [];
  String(t || '').split(',').forEach(p => { const q = p.trim(), m = q.match(/^(\d+)\s*-\s*(\d+)$/);
    if (m && +m[2] >= +m[1] && +m[2] - +m[1] < 500) for (let i = +m[1]; i <= +m[2]; i++) out.push(String(i)); else if (q) out.push(q); });
  return [...new Set(out)];
}
// Kompres foto di browser sebelum diunggah
function imgToData(f, max = 1100, q = 0.6) {
  return new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => { const r = Math.min(1, max / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * r); c.height = Math.round(im.height * r);
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(im.src); res(c.toDataURL('image/jpeg', q)); };
    im.onerror = () => rej(new Error('File gambar tidak dapat dibaca.')); im.src = URL.createObjectURL(f);
  });
}

// PDF Daftar Hadir (dipakai sekolah dan juri). o: {ev:{name,date,place,logos}, who, info:[[k,v]], head, rows, cols, signL, signName, file}
async function hadirPDF(o) {
  const lib = window.jspdf; if (!lib || !lib.jsPDF) return alert('Pustaka PDF belum termuat. Periksa koneksi internet lalu muat ulang halaman.');
  const doc = new lib.jsPDF({ unit: 'mm', format: 'a4' }); if (!doc.autoTable && !window.autoTable) return alert('Pustaka tabel PDF belum termuat. Muat ulang halaman.');
  const run = x => doc.autoTable ? doc.autoTable(x) : window.autoTable(doc, x), W = 210, M = 15, ev = o.ev || {};
  let lg = []; try { lg = JSON.parse(ev.logos || '[]'); } catch {}
  const imgs = (await Promise.all(lg.slice(0, 4).map(u => new Promise(r => { const i = new Image(); i.onload = () => r({ u, w: i.width, h: i.height }); i.onerror = () => r(null); i.src = u; })))).filter(Boolean);
  let y = 12;
  if (imgs.length) { const h = 16, ws = imgs.map(i => Math.min(28, i.w * h / i.h)); let x = (W - ws.reduce((a, b) => a + b, 0) - 3 * (ws.length - 1)) / 2; imgs.forEach((i, k) => { try { doc.addImage(i.u, 'PNG', x, y, ws[k], h); } catch {} x += ws[k] + 3; }); y += 21; }
  doc.setLineWidth(.8).line(M, y, W - M, y); doc.setLineWidth(.2).line(M, y + 1.2, W - M, y + 1.2); y += 9;
  doc.setTextColor(20).setFont('helvetica', 'bold').setFontSize(13);
  const t1 = doc.splitTextToSize('DAFTAR HADIR PESERTA ' + o.who, W - 2 * M); doc.text(t1, W / 2, y, { align: 'center' }); y += 6 * t1.length;
  const t2 = doc.splitTextToSize(String(ev.name || '').toUpperCase(), W - 2 * M); doc.text(t2, W / 2, y, { align: 'center' }); y += 6 * t2.length + 2;
  const tgl = ev.date ? new Date(ts(ev.date)).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' }) : '';
  doc.setFontSize(10);
  [['Hari/Tanggal', tgl], ['Tempat', ev.place], ...(o.info || [])].filter(a => a[1]).forEach(([k, v]) => { doc.setFont('helvetica', 'bold').text(k, M, y); doc.setFont('helvetica', 'normal'); const l = doc.splitTextToSize(': ' + v, W - 2 * M - 32); doc.text(l, M + 32, y); y += 5.2 * l.length; });
  run({ startY: y + 2, margin: { left: M, right: M, bottom: 18 }, theme: 'grid', head: [o.head], body: o.rows,
    styles: { font: 'helvetica', fontSize: 10, cellPadding: 2, minCellHeight: 11, valign: 'middle', lineColor: [90, 90, 90], lineWidth: .25, textColor: 20 },
    headStyles: { fillColor: [11, 93, 59], textColor: 255, halign: 'center', minCellHeight: 9 }, columnStyles: o.cols || {} });
  let fy = doc.lastAutoTable.finalY + 10; if (fy > 232) { doc.addPage(); fy = 25; }
  const rx = W - M - 60, tl = (ev.place ? ev.place + ', ' : '') + (ev.date ? new Date(ts(ev.date)).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' }) : '');
  doc.setFont('helvetica', 'normal').setFontSize(10.5); doc.text(tl, rx, fy); doc.text(o.signL || 'Pembimbing,', M, fy + 5.5); doc.text('Panitia Penyelenggara,', rx, fy + 5.5);
  doc.setFont('helvetica', 'bold'); doc.text('( ' + (o.signName || '') + ' )', M, fy + 28); doc.text('(......................................)', rx, fy + 28);
  const N = doc.getNumberOfPages(); for (let i = 1; i <= N; i++) { doc.setPage(i); doc.setFont('helvetica', 'italic').setFontSize(8).setTextColor(110); doc.text(String(ev.name || ''), M, 289); doc.text(`Halaman ${i} dari ${N}`, W - M, 289, { align: 'right' }); }
  doc.save(o.file || 'Daftar-Hadir.pdf');
}
