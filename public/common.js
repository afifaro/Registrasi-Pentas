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
    e.members.forEach((n, j) => { doc.text(`${j + 1}. ${n}`, L + 8, y); y += 5.5; }); y += 3;
  });
  need(40); y += 6; doc.setFontSize(10).text(doc.splitTextToSize('Simpan bukti ini dan tunjukkan kepada panitia saat daftar ulang. ' + (st.contact || ''), 170), L, y);
  doc.save('Bukti-' + school.replace(/[^\w]+/g, '_') + '.pdf');
}
