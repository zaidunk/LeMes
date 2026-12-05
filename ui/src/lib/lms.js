// Parser halaman Moodle LMS. Fungsi murni: menerima HTML/Document, tidak melakukan request.
const root = {};
(function () {
  'use strict';

  const ORIGIN = 'https://lms.telkomuniversity.ac.id';
  const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();
  // Atribut on*="…" dibuang sebelum di-parse: halaman extension ber-CSP ketat dan
  // Chrome melaporkan pelanggaran CSP untuk handler inline, walau tidak pernah dijalankan.
  const stripHandlers = (html) => html.replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  const parse = (html) => new DOMParser().parseFromString(stripHandlers(html), 'text/html');
  const abs = (href) => new URL(href, ORIGIN).href;

  function courseName(doc) {
    return clean(doc.title).replace(/^Course:\s*/i, '').replace(/\s*\|\s*LMS$/i, '');
  }

  function activityTitle(a) {
    const c = a.cloneNode(true);
    c.querySelectorAll('.accesshide, .sr-only, .visually-hidden, .badge').forEach((e) => e.remove());
    return clean(c.textContent);
  }

  // Daftar TP (assign) dan jurnal (quiz) pada halaman kursus.
  function parseCourse(doc) {
    const out = [];
    doc.querySelectorAll('li.section').forEach((sec) => {
      const section = clean(sec.getAttribute('aria-label') || sec.querySelector('.sectionname')?.textContent);
      const m = section.match(/modul\s*(\d+)/i);
      const modul = m ? parseInt(m[1], 10) : null;
      sec.querySelectorAll('li.activity').forEach((li) => {
        const type = (li.className.match(/modtype_(\w+)/) || [])[1];
        if (type !== 'assign' && type !== 'quiz') return;
        const a = li.querySelector('a[href*="/mod/"]');
        if (!a) return;
        const cmid = new URL(a.getAttribute('href'), ORIGIN).searchParams.get('id');
        const title = activityTitle(a);
        const kelas = (title.match(/\[([^\]]+)\]/) || [])[1] || null;
        out.push({ cmid, type, title, section, modul, kelas });
      });
    });
    return out;
  }

  function headers(table) {
    const heads = [...table.querySelectorAll('thead th')].map((th) => clean(th.textContent));
    return { heads, find: (re) => heads.findIndex((h) => re.test(h)) };
  }

  // Sel nama berisi inisial avatar (span.userinitials) dan tautan "Review attempt";
  // keduanya dibuang dari salinan sel supaya yang terbaca hanya nama.
  function cellName(td) {
    if (!td) return '';
    const c = td.cloneNode(true);
    c.querySelectorAll('.userinitials, .userpicture, .reviewlink, img, .accesshide, .sr-only').forEach((e) => e.remove());
    const link = c.querySelector('a[href*="/user/"]');
    return clean((link || c).textContent);
  }

  const RE = {
    nim: /^(ID number|Nomor ID|NIM)/i,
    name: /^(First name|Nama depan|Nama)/i,
    status: /^(Status)/i,
    grade: /^(Grade|Nilai)/i,
    resp: /^(Response|Respon|Jawaban)\s*\d+/i,
    files: /^(File submissions|Pengumpulan file|File)/i,
  };

  const digits = (s) => (s.match(/\d{6,}/) || [])[0] || s;

  // Tabel laporan quiz (overview / responses). Satu halaman.
  function parseQuizReport(doc) {
    const t = doc.querySelector('table#attempts') || doc.querySelector('table.generaltable');
    if (!t) return { rows: [] };
    const { heads, find } = headers(t);
    const iNim = find(RE.nim), iName = find(RE.name), iStatus = find(RE.status), iGrade = find(RE.grade);
    const respCols = heads.map((h, i) => (RE.resp.test(h) ? i : -1)).filter((i) => i >= 0);
    const rows = [];
    t.querySelectorAll('tbody tr').forEach((tr) => {
      const link = tr.querySelector('a[href*="review.php"]');
      if (!link) return;
      const attemptId = new URL(link.getAttribute('href'), ORIGIN).searchParams.get('attempt');
      const cells = [...tr.querySelectorAll('td')];
      const tds = cells.map((td) => clean(td.textContent));
      rows.push({
        key: attemptId,
        attemptId,
        nim: iNim >= 0 ? digits(tds[iNim] || '') : '',
        name: iName >= 0 ? cellName(cells[iName]) : '',
        status: iStatus >= 0 ? tds[iStatus] || '' : '',
        grade: iGrade >= 0 ? tds[iGrade] || '' : '',
        resp: respCols.map((i) => tds[i] || ''),
      });
    });
    return { rows };
  }

  // Nama file -> NIM dan kode asprak. Contoh: Jurnal_MOD_01_103052500066_MFF.pdf
  function fileInfo(url) {
    const name = decodeURIComponent(new URL(url).pathname.split('/').pop() || '');
    const m = name.match(/(\d{8,})[_-]([A-Za-z0-9]{2,8})\.[A-Za-z0-9]+$/);
    return {
      name,
      ext: (name.split('.').pop() || '').toLowerCase(),
      nim: m ? m[1] : null,
      code: m ? m[2].toUpperCase() : null,
    };
  }

  function filesIn(scope) {
    const seen = new Set();
    const files = [];
    scope.querySelectorAll('a[href*="pluginfile.php"]').forEach((a) => {
      const url = abs(a.getAttribute('href')).split('?')[0];
      if (seen.has(url)) return;
      seen.add(url);
      files.push({ url, ...fileInfo(url) });
    });
    return files;
  }

  // Halaman review satu attempt: berkas jawaban pada soal.
  function parseReviewFiles(doc) {
    const files = [];
    const seen = new Set();
    doc.querySelectorAll('div.que').forEach((q) => {
      filesIn(q).forEach((f) => {
        if (!seen.has(f.url)) {
          seen.add(f.url);
          files.push(f);
        }
      });
    });
    return files;
  }

  // Tabel penilaian TP. Satu halaman.
  function parseAssignGrading(doc) {
    const t = doc.querySelector('table.generaltable');
    if (!t) return { rows: [] };
    const { find } = headers(t);
    const iNim = find(RE.nim), iName = find(RE.name), iStatus = find(RE.status), iGrade = find(RE.grade);
    const rows = [];
    t.querySelectorAll('tbody tr').forEach((tr) => {
      const tds = [...tr.querySelectorAll('td')];
      if (tds.length < 5) return;
      const txt = tds.map((td) => clean(td.textContent));
      const nim = iNim >= 0 ? digits(txt[iNim] || '') : '';
      const name = iName >= 0 ? cellName(tds[iName]) : '';
      if (!nim && !name) return;
      rows.push({
        key: nim || name,
        nim,
        name,
        status: iStatus >= 0 ? txt[iStatus] : '',
        grade: iGrade >= 0 ? txt[iGrade] : '',
        files: filesIn(tr),
      });
    });
    return { rows };
  }

  // Jawaban pilihan ganda kepuasan 1-5 (bahasa Indonesia/Inggris) -> angka.
  function ratingFromText(text) {
    const s = (text || '').toLowerCase();
    if (/very dissatisfied|sangat tidak puas/.test(s)) return 1;
    if (/dissatisfied|tidak puas/.test(s)) return 2;
    if (/very satisfied|sangat puas/.test(s)) return 5;
    if (/satisfied|puas/.test(s)) return 4;
    if (/fair|cukup/.test(s)) return 3;
    return null;
  }

  // Pilih kolom "Response N" yang paling banyak berisi rating, lalu isi row.rating.
  function applyRatings(rows) {
    const counts = [];
    rows.forEach((r) =>
      r.resp.forEach((t, i) => {
        if (t.length < 150 && ratingFromText(t) != null) counts[i] = (counts[i] || 0) + 1;
      })
    );
    let best = -1, top = 0;
    counts.forEach((c, i) => {
      if (c > top) { top = c; best = i; }
    });
    rows.forEach((r) => {
      const t = best >= 0 ? r.resp[best] || '' : '';
      r.rating = best >= 0 ? ratingFromText(t) : null;
      r.ratingText = clean(t.replace(/\[(INA|ENG)\]/g, ' / ')).replace(/^\/\s*/, '');
    });
    return best >= 0;
  }

  root.LMS = {
    ORIGIN, parse, courseName, parseCourse, parseQuizReport, parseReviewFiles,
    parseAssignGrading, fileInfo, ratingFromText, applyRatings,
  };
})();
export const LMS = root.LMS;
