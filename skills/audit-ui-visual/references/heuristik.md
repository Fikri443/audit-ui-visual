# Heuristik audit visual

Ini daftar periksa yang dipakai saat menilai setiap screenshot. Lihat gambarnya sendiri dengan tool pembaca gambar host (`Read` di Claude Code, `view_image` di Codex).
Jangan menilai dari kode. Setiap temuan harus bisa ditunjuk di gambar, karena butuh koordinat pin.

## A. Pola lintas halaman (cek dulu, biasanya akar masalah)

| Kode | Pola | Tanda di layar |
|---|---|---|
| G1 | Identitas halaman ganda | Judul di header + eyebrow + h1 + menu aktif menyebut hal yang sama; halaman detail punya judul generik ("Detail konten") yang tidak menyebut objeknya |
| G2 | Angka yang tampak salah | Persen > 100% yang sah secara rumus tapi tampak rusak, mean terseret outlier, sumbu grafik didominasi satu batang, "+4.405%" |
| G3 | Ketiadaan data dipajang | Banyak kartu/kolom "tidak tersedia", "—", "0", footnote [p][o]; pesan yang sama diulang per sel |
| G4 | Cakupan/filter tersebar | Pemilih scope di sidebar + baris eyebrow cakupan + kontrol filter dengan gaya berbeda-beda; teks bantu menunjuk lokasi yang salah |
| G5 | Penjelasan menumpuk di atas data | Rumus, banner info, petunjuk penggunaan muncul sebelum tabel setiap kali dibuka |
| G6 | Bahasa sistem bocor | stub, ingest, collector, cdp, run #, slug/kunci kode (kpi_summary), nama protokol |
| G7 | Tipografi berisik | Monospace/kapital untuk label, tanggal, header tabel; banyak garis bawah; tanggal membungkus 2–3 baris |
| G8 | HP belum dirancang | Sidebar dirender di atas konten, strip menu terpotong, tabel desktop dipaksakan, kartu menempel tepi, label sumbu bertumpuk |

Pola tambahan yang sering muncul: ruang kosong besar (satu kartu di kanvas lebar), dua CTA identik
berdekatan, empty state raksasa bergaris putus, tombol terpotong ("Kirim..."), aksi destruktif sejajar aksi
aman, bisa menonaktifkan/menurunkan diri sendiri, durasi/waktu tidak terekam (00:00:00), dekorasi tanpa
makna (timecode, strip warna), legenda yang ditempel jauh dari grafiknya.

## B. Per halaman, tanyakan

1. **Identitas:** apakah dalam 1 detik jelas ini halaman apa dan objek apa? Berapa kali judulnya ditulis?
2. **Tugas utama:** apa yang dicari pengguna di sini? Apakah itu terlihat di layar pertama (fold 900px)?
3. **Hierarki:** apa yang paling menonjol? Apakah itu memang yang terpenting?
4. **Kebisingan:** berapa persen layar berisi teks bantu, "tidak tersedia", atau pengulangan?
5. **Kepercayaan angka:** ada angka yang membuat orang awam berpikir aplikasinya rusak?
6. **Kontrol:** apakah gaya kontrolnya konsisten (tinggi, font, bentuk)? Apakah target kliknya cukup besar?
7. **Bahasa:** apakah istilahnya dipahami pengguna akhir (tim marketing, bukan developer)?
8. **Kerapatan:** ada ruang kosong yang terbuang, atau sebaliknya kartu yang terlalu padat?
9. **State:** kosong, error, loading, sampel kecil: apakah ditangani dan ukurannya proporsional?
10. **Responsif/tema:** apakah ada overflow horizontal di 390px? Di mode gelap, apakah kartu menyatu dengan latar?

Catat juga **yang sudah bagus** (1–3 poin per halaman). Audit jujur menyebut keduanya.

## C. Severity

| Level | Arti | Contoh |
|---|---|---|
| Kritis | Merusak kepercayaan atau membuat halaman tidak bisa dipakai | ER 50.938%, sidebar menutupi konten di HP |
| Tinggi | Pengguna bingung atau informasi utama tenggelam | judul ganda, 7 kartu "tidak tersedia", isi laporan di layar kedua |
| Sedang | Mengganggu, menambah beban baca | istilah teknis, banner permanen, kontrol tidak konsisten |
| Kecil | Kerapian | tanggal membungkus, garis bawah, label mono |

## D. Skor halaman (1–10)

- **8–10:** bersih; hanya temuan Kecil.
- **6–7:** layak dipakai; 1–2 temuan Tinggi, tanpa Kritis.
- **4–5:** tugas utama terhambat; ada Kritis, atau ≥3 Tinggi.
- **1–3:** rusak atau tidak bisa dipakai.

Skor total adalah rata-rata semua halaman (dihitung otomatis di template). Jangan membulatkan ke atas
supaya terdengar enak.

## E. Format satu temuan (masuk ke array `PAGES[].f`)

```js
{ s: 'tinggi', t: 'Judul singkat masalahnya', d: 'Kenapa ini masalah, dengan angka/teks yang terlihat di layar.',
  fix: 'Usulan konkret: apa diganti jadi apa.', x: 22, y: 15.5 }   // x,y = % dari lebar/tinggi gambar
```

- Koordinat diambil dari gambar yang dilihat. Bagi posisi piksel dengan ukuran gambar asli; screenshot
  1600×900 yang diperkecil ke 1280 tetap memakai persen yang sama.
- Tulis kalimat dengan kata yang terlihat di layar (kutip label aslinya) supaya bisa diverifikasi.
- Jangan menebak data. Kalau angka di mockup ilustrasi, tandai "ilustrasi" atau `contoh`.
