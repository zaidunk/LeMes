// Logika pemindaian, pengunduhan, dan CSV. Semua akses ke LMS lewat content script (GET saja).
import {LMS} from './lms.js';
import {demo, isDemo} from './demo';
import type {Act, ClassifiedRec, Ctl, Kind, Prefs, Rec} from './types';

export const DEFAULT_PREFS: Prefs = {
  codes: '',
  nims: '',
  includeUnknown: false,
  pdf: true,
  zip: true,
  other: false,
  skipDone: true,
};

// ---------- penyimpanan ----------
export const store = {
  async get<T>(key: string): Promise<T | undefined> {
    if (isDemo) {
      const v = localStorage.getItem(key);
      return v ? (JSON.parse(v) as T) : undefined;
    }
    return (await chrome.storage.local.get(key))[key] as T | undefined;
  },
  async set(key: string, value: unknown) {
    if (isDemo) return void localStorage.setItem(key, JSON.stringify(value));
    await chrome.storage.local.set({[key]: value});
  },
};

// ---------- tab dan permintaan ----------
async function activeLmsTab() {
  const [tab] = await chrome.tabs.query({active: true, lastFocusedWindow: true});
  if (!tab || !tab.url || !tab.url.startsWith(LMS.ORIGIN + '/')) return null;
  return tab;
}
async function send(tabId: number, msg: unknown): Promise<any> {
  try {
    return await chrome.tabs.sendMessage(tabId, msg);
  } catch {
    await chrome.scripting.executeScript({target: {tabId}, files: ['content.js']});
    return await chrome.tabs.sendMessage(tabId, msg);
  }
}
async function fetchDoc(tabId: number, path: string): Promise<Document> {
  const r = await send(tabId, {type: 'fetch', path});
  if (!r) throw new Error('Tab LMS tidak merespons. Muat ulang halaman LMS.');
  if (r.finalPath && /^\/login\//.test(r.finalPath)) throw new Error('Sesi LMS habis. Login ulang di tab LMS lalu coba lagi.');
  if (!r.ok) throw new Error(`Gagal memuat (${r.status || r.error})`);
  return LMS.parse(r.text);
}

export type Detect = {ok: true; tabId: number; courseId: string} | {ok: false; message: string};

export async function detectCourse(): Promise<Detect> {
  if (isDemo) return {ok: true, tabId: 0, courseId: demo.courseId};
  const tab = await activeLmsTab();
  if (!tab) return {ok: false, message: 'Buka halaman LMS (lms.telkomuniversity.ac.id), lalu masuk ke salah satu matkul.'};
  try {
    const ctx = await send(tab.id!, {type: 'ctx'});
    if (!ctx || !ctx.courseId) return {ok: false, message: 'Buka salah satu halaman matkul agar extension tahu matkul yang dipakai.'};
    return {ok: true, tabId: tab.id!, courseId: ctx.courseId};
  } catch {
    return {ok: false, message: 'Tidak bisa terhubung ke tab LMS. Muat ulang halaman LMS.'};
  }
}

export async function loadCourse(tabId: number, courseId: string): Promise<{name: string; acts: Act[]}> {
  if (isDemo) return demo.course();
  const doc = await fetchDoc(tabId, '/course/view.php?id=' + courseId);
  return {name: LMS.courseName(doc) || 'Course ' + courseId, acts: LMS.parseCourse(doc)};
}

// ---------- pemindaian ----------
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function pool<T>(items: T[], n: number, ctl: Ctl, fn: (item: T, i: number) => Promise<void>) {
  let i = 0;
  const workers = Array.from({length: Math.min(n, items.length)}, async () => {
    while (i < items.length && !ctl.cancelled()) {
      const idx = i++;
      await fn(items[idx], idx);
      await sleep(60);
    }
  });
  await Promise.all(workers);
}

// Telusuri halaman 0,1,2,… (tanpa mengubah preferensi tampilan LMS) sampai tidak ada baris baru.
async function collectPages(tabId: number, path: string, parser: (d: Document) => {rows: any[]}, ctl: Ctl) {
  const all: any[] = [];
  const seen = new Set<string>();
  for (let p = 0; p < 80 && !ctl.cancelled(); p++) {
    const {rows} = parser(await fetchDoc(tabId, `${path}&page=${p}`));
    const fresh = rows.filter((r) => !seen.has(r.key));
    if (!fresh.length) break;
    fresh.forEach((r) => seen.add(r.key));
    all.push(...fresh);
  }
  return all;
}

const isFinished = (s: string) => /finished|selesai/i.test(s);

async function scanQuiz(tabId: number, courseId: string, act: Act, ctl: Ctl): Promise<Rec[]> {
  const base = `/mod/quiz/report.php?id=${act.cmid}`;
  ctl.log(`${act.title}: membaca daftar attempt`);
  const rows = await collectPages(tabId, `${base}&mode=overview`, LMS.parseQuizReport, ctl);
  const resp = await collectPages(tabId, `${base}&mode=responses`, LMS.parseQuizReport, ctl);
  const respById = new Map(resp.map((r) => [r.attemptId, r]));
  rows.forEach((r) => (r.resp = respById.get(r.attemptId)?.resp || []));
  if (!LMS.applyRatings(rows)) ctl.log('Kolom rating (Q.2) tidak ditemukan di laporan Responses.', 'warn');

  // Satu attempt per NIM: pilih yang selesai dan terbaru.
  const byNim = new Map<string, any>();
  rows.forEach((r) => {
    const k = r.nim || r.attemptId;
    const cur = byNim.get(k);
    const fin = isFinished(r.status);
    const curFin = cur && isFinished(cur.status);
    if (!cur || (fin && !curFin) || (fin === curFin && Number(r.attemptId) > Number(cur.attemptId))) byNim.set(k, r);
  });
  const chosen = [...byNim.values()];

  const cache = ((await store.get<Record<string, any>>('cache:' + courseId)) || {}) as Record<string, any>;
  let done = 0;
  await pool(chosen, 4, ctl, async (r) => {
    let files = cache[r.attemptId];
    if (!files) {
      files = LMS.parseReviewFiles(await fetchDoc(tabId, `/mod/quiz/review.php?attempt=${r.attemptId}&showall=1`));
      if (isFinished(r.status)) cache[r.attemptId] = files;
    }
    r.files = files;
    ctl.progress(++done, chosen.length, `Attempt ${act.kelas || ''}`.trim());
  });
  await store.set('cache:' + courseId, cache);

  // Pelajari NIM -> kode asprak untuk memfilter TP.
  const rosterKey = 'roster:' + courseId;
  const roster = ((await store.get<Record<string, string>>(rosterKey)) || {}) as Record<string, string>;
  chosen.forEach((r) => {
    const code = (r.files || []).map((f: any) => f.code).find(Boolean);
    if (r.nim && code) roster[r.nim] = code;
  });
  await store.set(rosterKey, roster);

  return chosen
    .filter((r) => r.files)
    .map((r) => ({
      kind: 'jurnal' as Kind,
      cmid: act.cmid,
      modul: act.modul,
      kelas: act.kelas,
      title: act.title,
      nim: r.nim,
      name: r.name,
      status: r.status,
      grade: r.grade,
      rating: r.rating,
      ratingText: r.ratingText,
      files: r.files,
      codes: [...new Set<string>(r.files.map((f: any) => f.code).filter(Boolean))],
    }));
}

async function scanAssign(tabId: number, act: Act, ctl: Ctl): Promise<Rec[]> {
  ctl.log(`${act.title}: membaca tabel penilaian`);
  const rows = await collectPages(tabId, `/mod/assign/view.php?id=${act.cmid}&action=grading`, LMS.parseAssignGrading, ctl);
  ctl.progress(rows.length, rows.length, 'Praktikan');
  return rows.map((r) => ({
    kind: 'tp' as Kind,
    cmid: act.cmid,
    modul: act.modul,
    kelas: null,
    title: act.title,
    nim: r.nim,
    name: r.name,
    status: r.status,
    grade: r.grade,
    rating: null,
    ratingText: '',
    files: r.files,
    codes: [],
  }));
}

export async function scanActivity(tabId: number, courseId: string, act: Act, ctl: Ctl): Promise<Rec[]> {
  if (isDemo) return demo.scan(act, ctl);
  return act.type === 'quiz' ? scanQuiz(tabId, courseId, act, ctl) : scanAssign(tabId, act, ctl);
}

// ---------- klasifikasi ----------
export const parseCodes = (s: string) => s.split(/[\s,;]+/).map((x) => x.trim().toUpperCase()).filter(Boolean);

async function rosterSet(courseId: string, prefs: Prefs) {
  const codes = parseCodes(prefs.codes);
  const roster = ((await store.get<Record<string, string>>('roster:' + courseId)) || {}) as Record<string, string>;
  const set = new Set<string>(prefs.nims.match(/\d{6,}/g) || []);
  Object.entries(roster).forEach(([nim, code]) => codes.includes(code) && set.add(nim));
  return set;
}

export async function classify(recs: Rec[], courseId: string, prefs: Prefs): Promise<ClassifiedRec[]> {
  const roster = await rosterSet(courseId, prefs);
  const codes = parseCodes(prefs.codes);
  return recs.map((r) => {
    let cls: ClassifiedRec['cls'];
    if (r.kind === 'jurnal') cls = !r.codes.length ? 'unknown' : r.codes.some((c) => codes.includes(c)) ? 'mine' : 'other';
    else cls = !roster.size ? 'unknown' : roster.has(r.nim) ? 'mine' : 'other';
    return {...r, cls};
  });
}
export const isIncluded = (r: ClassifiedRec, prefs: Prefs) => r.cls === 'mine' || (prefs.includeUnknown && r.cls === 'unknown');

// ---------- unduhan ----------
const safe = (s: string) => String(s).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/[. ]+$/, '').trim() || '_';

function extOk(ext: string, prefs: Prefs) {
  if (ext === 'pdf') return prefs.pdf;
  if (ext === 'zip') return prefs.zip;
  return prefs.other;
}
function folderFor(r: Rec, courseName: string) {
  const modul = r.modul != null ? 'Modul ' + String(r.modul).padStart(2, '0') : 'Lainnya';
  return ['LMS-Asprak', safe(courseName), modul, r.kind === 'jurnal' ? 'Jurnal' : 'TP', safe(r.kelas || 'semua')].join('/');
}
export function filesToGet(recs: ClassifiedRec[], prefs: Prefs) {
  const out: {rec: ClassifiedRec; file: Rec['files'][number]}[] = [];
  recs.forEach((rec) => rec.files.filter((f) => extOk(f.ext, prefs)).forEach((file) => out.push({rec, file})));
  return out;
}

function downloadOne(url: string, filename: string): Promise<{ok: boolean; err?: string}> {
  if (isDemo) return demo.download();
  return new Promise((resolve) => {
    chrome.downloads.download({url, filename, conflictAction: 'uniquify', saveAs: false}, (id) => {
      if (chrome.runtime.lastError || id === undefined) return resolve({ok: false, err: chrome.runtime.lastError?.message || 'gagal'});
      const onDone = (d: chrome.downloads.DownloadDelta) => {
        if (d.id !== id || !d.state) return;
        if (d.state.current === 'complete') {
          chrome.downloads.onChanged.removeListener(onDone);
          resolve({ok: true});
        } else if (d.state.current === 'interrupted') {
          chrome.downloads.onChanged.removeListener(onDone);
          resolve({ok: false, err: d.error?.current || 'terputus'});
        }
      };
      chrome.downloads.onChanged.addListener(onDone);
      chrome.downloads.search({id}, ([d]) => {
        if (d && d.state === 'complete') {
          chrome.downloads.onChanged.removeListener(onDone);
          resolve({ok: true});
        }
      });
    });
  });
}

export async function downloadFiles(recs: ClassifiedRec[], courseId: string, courseName: string, prefs: Prefs, ctl: Ctl) {
  const doneKey = 'done:' + courseId;
  const done = new Set<string>(((await store.get<string[]>(doneKey)) || []) as string[]);
  let items = filesToGet(recs, prefs);
  const total = items.length;
  if (prefs.skipDone) items = items.filter((x) => !done.has(x.file.url));
  if (!items.length) return ctl.log(`Tidak ada file untuk diunduh (${total} sudah pernah diunduh atau tidak ada).`, 'warn');
  let n = 0;
  let fail = 0;
  await pool(items, 3, ctl, async ({rec, file}) => {
    const res = await downloadOne(file.url, `${folderFor(rec, courseName)}/${safe(file.name)}`);
    if (res.ok) done.add(file.url);
    else {
      fail++;
      ctl.log(`Gagal: ${file.name} (${res.err})`, 'err');
    }
    ctl.progress(++n, items.length, 'Unduh');
  });
  await store.set(doneKey, [...done]);
  ctl.log(`Unduhan selesai: ${n - fail} berhasil, ${fail} gagal. Lokasi: Downloads/LMS-Asprak`, fail ? 'warn' : 'ok');
}

// ---------- CSV ----------
export async function exportCsv(recs: ClassifiedRec[], courseName: string, kind: Kind, ctl: Ctl) {
  if (!recs.length) return ctl.log('Tidak ada data untuk diekspor.', 'warn');
  const cols = ['matkul', 'jenis', 'modul', 'kelas', 'judul', 'nim', 'nama', 'status', 'nilai', 'rating', 'rating_teks', 'kode_asprak', 'klasifikasi', 'file'];
  const q = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [cols.join(',')];
  recs.forEach((r) =>
    lines.push(
      [
        courseName, r.kind, r.modul ?? '', r.kelas ?? '', r.title, r.nim, r.name, r.status, r.grade,
        r.rating ?? '', r.ratingText, r.codes.join('|'), r.cls, r.files.map((f) => f.name).join(' | '),
      ].map(q).join(','),
    ),
  );
  const url = URL.createObjectURL(new Blob(['﻿' + lines.join('\r\n')], {type: 'text/csv'}));
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  const res = await downloadOne(url, `LMS-Asprak/${safe(courseName)}/rekap_${kind}_${stamp}.csv`);
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  ctl.log(res.ok ? `CSV tersimpan (${recs.length} baris).` : 'Gagal menyimpan CSV: ' + res.err, res.ok ? 'ok' : 'err');
}
