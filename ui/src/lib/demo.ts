// Data contoh untuk membuka panel di tab biasa (tanpa extension) saat pengembangan.
// Aktif hanya bila chrome.runtime tidak ada; tidak pernah dipakai di extension asli.
import type {Act, Ctl, Rec} from './types';

export const isDemo = typeof chrome === 'undefined' || !chrome.runtime?.id;

const names = ['Alya Putri Rahma', 'Bagas Dwi Pratama', 'Citra Ayu Lestari', 'Dimas Arya Nugraha', 'Eka Salsabila', 'Farhan Maulana', 'Gita Permata Sari', 'Hafiz Ramadhan'];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const demo = {
  courseId: '16',
  course(): {name: string; acts: Act[]} {
    const acts: Act[] = [];
    for (let m = 1; m <= 6; m++) {
      acts.push({cmid: `a${m}`, type: 'assign', title: `TP Modul ${m}`, section: `Modul ${m}`, modul: m, kelas: null});
      ['01', '02', '03'].forEach((k) =>
        acts.push({cmid: `q${m}${k}`, type: 'quiz', title: `[DS-49-${k}] JURNAL MODUL ${m}`, section: `Modul ${m}`, modul: m, kelas: `DS-49-${k}`}),
      );
    }
    return {name: 'STRUKTUR DATA S1 DATA SAINS', acts};
  },
  async scan(act: Act, ctl: Ctl): Promise<Rec[]> {
    const out: Rec[] = [];
    for (let i = 0; i < 24; i++) {
      await sleep(25);
      ctl.progress(i + 1, 24, act.kelas || 'Praktikan');
      const nim = String(103022500000 + i * 7 + Number(act.cmid.replace(/\D/g, '')) % 5);
      const mine = i % 3 !== 0;
      const code = mine ? 'MFF' : 'XYZ';
      out.push({
        kind: act.type === 'quiz' ? 'jurnal' : 'tp',
        cmid: act.cmid,
        modul: act.modul,
        kelas: act.kelas,
        title: act.title,
        nim,
        name: names[i % names.length],
        status: act.type === 'quiz' ? 'Finished' : 'Submitted',
        grade: '',
        rating: act.type === 'quiz' ? 3 + (i % 3) : null,
        ratingText: '',
        files: [
          {url: `https://example.invalid/${nim}.pdf`, name: `Jurnal_MOD_01_${nim}_${code}.pdf`, ext: 'pdf', nim, code},
          {url: `https://example.invalid/${nim}.zip`, name: `Jurnal_MOD_01_${nim}_${code}.zip`, ext: 'zip', nim, code},
        ],
        codes: act.type === 'quiz' ? [code] : [],
      });
    }
    return out;
  },
  async download() {
    await sleep(60);
    return {ok: true};
  },
};
