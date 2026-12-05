# LeMeS

Extension Chrome untuk asprak: mengunduh jawaban jurnal/TP praktikan sendiri dan merekap rating (Q.2) ke CSV.
Bekerja pada **matkul yang sedang dibuka** di tab LMS, jadi berlaku untuk matkul dan kelas mana pun.

## Struktur folder

| Folder | Isi |
|---|---|
| `extension/` | **Folder yang dimuat Chrome**: `manifest.json`, `background.js`, `content.js`, dan `panel/` (hasil build UI). |
| `ui/` | Kode sumber tampilan (React + Astryx, font Inter). Hanya perlu dibuka bila ingin mengubah tampilan. |

## Pasang

1. Buka `chrome://extensions`, aktifkan **Developer mode**.
2. Klik **Load unpacked**, pilih folder `extension`.
3. Buka LMS, login, masuk ke halaman matkul, lalu klik ikon extension untuk membuka side panel.
   Setelah memperbarui kode, klik ikon reload pada kartu extension.

## Cara pakai

1. **Pengaturan**: isi kode asprak (misal `MFF`; boleh lebih dari satu, pisahkan koma).
2. **Pilih data**: pilih Jurnal atau TP, lalu centang modul. Tombol kelas memilih semua jurnal kelas itu.
3. **Pindai**: membaca daftar praktikan. Jurnal dipindai dengan membuka tiap attempt untuk membaca nama file.
4. **Hasil**: lihat ringkasan (Saya / Lain / ?), rating rata-rata, dan daftar praktikan. Lalu **Unduh file** atau **Ekspor CSV**.

Berkas tersimpan di `Downloads/LMS-Asprak/<matkul>/Modul NN/<Jurnal|TP>/<kelas>/…`.

## Cara praktikan disaring

- **Jurnal**: kode asprak dibaca dari nama file (`Jurnal_MOD_01_<NIM>_<KODE>.pdf`).
- **TP**: nama file tidak memuat kode asprak, jadi disaring lewat NIM. Daftar NIM terisi otomatis dari jurnal yang pernah dipindai
  di matkul itu, ditambah NIM manual. **Pindai satu jurnal dulu**, baru TP.
- Praktikan yang belum mengumpulkan jurnal dan tidak ada di daftar NIM berstatus `?` (tidak terklasifikasi).

## Rating

Kolom "Response" pada laporan Responses yang berisi jawaban kepuasan dipetakan ke angka:
Sangat Tidak Puas = 1, Tidak Puas = 2, Cukup = 3, Puas = 4, Sangat Puas = 5.

## Jaminan baca-saja

- Semua permintaan ke LMS adalah **HTTP GET** lewat `extension/content.js`, hanya ke empat jenis halaman:
  `course/view.php`, `mod/quiz/report.php` (mode overview/responses), `mod/quiz/review.php`,
  `mod/assign/view.php?action=grading`. URL lain, termasuk yang memuat `sesskey`, ditolak.
- Tidak ada fitur mengisi nilai, mengirim form, atau mengubah pengaturan apa pun.
- Pemindaian tidak mengirim parameter tampilan (`pagesize`, dsb.) agar tidak mengubah preferensi akun LMS-mu.
- Data hanya disimpan di `chrome.storage.local` browsermu. Font Inter dibundel lokal; tidak ada permintaan ke server luar.
- Izin: `sidePanel`, `storage`, `downloads`, `scripting`, dan akses ke `lms.telkomuniversity.ac.id` saja.

## Mengubah tampilan

```bash
cd ui
npm install
npm run build   # menulis ke extension/panel
```

Tampilan memakai komponen Astryx. Warna, font (Inter, bobot 400 dan 500), dan animasi hover/klik diatur di satu tempat:
`ui/src/theme/lmsTheme.ts`. Setelah mengubahnya jalankan `npx astryx theme build src/theme/lmsTheme.ts`, lalu `npm run build`.

## Catatan

- Jika login habis, pemindaian berhenti dan meminta login ulang di tab LMS.
- Opsi "Lewati file yang pernah diunduh" memakai catatan lokal; matikan jika kamu sudah menghapus file dan ingin mengunduh ulang.
- Jika HTML Moodle berubah, penyesuaian ada di `ui/src/lib/lms.js` (satu-satunya tempat selektor).
