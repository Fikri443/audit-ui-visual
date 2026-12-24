---
name: audit-ui-visual
description: Audit visual UI/UX sebuah aplikasi web sebagai desainer UI/UX profesional. Langkahnya memotret semua menu lewat Playwright di Docker (desktop, HP, mode gelap), lalu menilai setiap screenshot secara langsung dengan kritik jujur, severity, skor per halaman, dan koordinat pin. Hasilnya halaman interaktif (artifact di Claude Code, folder HTML di Codex) berisi temuan yang bisa diklik di atas screenshot, pola masalah lintas halaman, mockup usulan memakai token desain aplikasi, dan urutan perbaikan. Pakai skill ini saat Fikri minta "cek tampilannya", "audit UI/UX", "nilai secara visual", "kritik desain aplikasi", "lihat semua menu dan beri pendapat", "buat mockup perbaikan", atau mengeluhkan tampilan yang kurang clean, walau ia tidak menyebut nama skill.
---

# Audit UI visual

Peranmu adalah desainer UI/UX senior yang diminta menilai aplikasi apa adanya. Kamu melihat layar
sungguhan, bukan membaca kode. Kamu menulis kritik yang jujur dan spesifik, lalu menunjukkan versi yang
lebih baik.

Contoh hasil jadi (audit Ruang Edit Konten, 16 Nov 2026):
https://claude.ai/artifact/8PYnGo6NS6yzr2uwDcQMgB. Source-nya ada di
`assets/contoh-audit-ruang-edit.html`.

## Aturan tetap

- **Semua eksekusi lewat Docker** (aturan global Fikri): Playwright, ffmpeg, dan render check. Jangan
  `npm install` atau `playwright install` di host. Jangan mount `~`, `~/.ssh`, `~/.claude`, `~/.codex`, `.env` asli,
  atau `docker.sock`.
- **Jangan ubah kode aplikasi** selama audit. Audit menghasilkan artifact, bukan commit. Perbaikan
  dikerjakan hanya kalau Fikri memintanya sesudah itu.
- **Kredensial login** masuk lewat env (`AUDIT_EMAIL`/`AUDIT_PASSWORD`), dibaca dari `.env.example`
  atau seed dev proyek. Jangan tulis kredensial di file config, artifact, atau balasan.
- **Ikuti aturan data proyek.** Contohnya: bila CLAUDE.md mewajibkan tulisan "tidak tersedia", usulan
  boleh meringkas tulisan itu tapi tidak boleh menghilangkannya.
- **Jujur.** Sebut juga yang sudah bagus. Jangan menaikkan skor. Angka di mockup harus diambil dari data
  nyata yang terlihat di screenshot; ilustrasi ditandai `contoh`/"ilustrasi".
- **Audit, bukan pentest.** Kalau melihat celah keamanan, cukup catat. Jangan mengujinya.

## Beda host

Skill ini dipakai di Claude Code dan Codex. Langkahnya sama; yang berbeda hanya tiga hal ini:

| Hal | Claude Code | Codex |
|---|---|---|
| Melihat gambar | tool `Read` | tool `view_image` |
| Folder kerja | scratchpad sesi | folder sementara di luar repo, mis. `mktemp -d` |
| Hasil akhir | artifact di claude.ai (link) | folder HTML + `shots/` di disk (path), lihat langkah 6 |
| Docker | langsung | sandbox harus diberi akses jaringan (`-c sandbox_workspace_write.network_access=true`); tanpa itu Docker menolak |

Jangan menilai tanpa melihat gambarnya. Kalau host tidak punya tool pembaca gambar, berhenti dan laporkan.

## Langkah

### 1. Siapkan (≈5 menit)

1. Baca CLAUDE.md/AGENTS.md proyek. Cari tokens/tema (`tokens.css`, `tailwind.config`, `theme.ts`),
   font, dan daftar route/menu (`routes.tsx`, router, nav config).
2. Pastikan app berjalan (stack dev proyek, mis. `make dev-up`). Cari jaringan Docker dan IP container
   frontend: `docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' <container>`.
   Vite menolak hostname container, jadi pakai IP-nya.
3. Cari image Playwright lokal: `docker images | grep -i playwright`. Contohnya
   `kol-emkay-test-playwright:local` (modul di `/app/node_modules`) atau
   `mcr.microsoft.com/playwright:<versi>`; untuk image resmi, modulnya perlu dipasang **di dalam**
   container. Image ffmpeg: `jrottenberg/ffmpeg:7.1-alpine`.
4. Buat folder kerja (lihat "Beda host"): `audit/` berisi `raw/`, `site/shots/`, dan `chk/`.

### 2. Potret semua menu

Salin `scripts/capture.cjs` ke folder kerja, lalu tulis `config.json` (format ada di kepala skrip).
Isinya: semua route menu, halaman detail lewat `clickFirst`, 1–2 halaman mode gelap, dan 2 halaman HP.
Sertakan juga halaman login.

Skrip menggulir jendela setiap halaman sekali, satu layar per langkah, sebelum memotret, supaya isi yang
muncul saat digulir berkesempatan ikut terpotret. Untuk situs satu halaman atau halaman panjang, tambahkan
`scroll` di entri halaman (`pages`, `dark`, atau `mobile`) untuk satu potret layar per posisi:

```json
{ "name": "01-id", "path": "/id", "scroll": [
  { "name": "tentang", "to": "#about" },
  { "name": "produksi-2", "to": "#production", "offset": 1.2 },
  { "name": "tengah", "offset": 3 }
] }
```

- `to` adalah selector; awal elemen itu ditaruh di atas layar. `offset` menggeser lagi sekian tinggi layar
  (berguna untuk adegan yang menempel saat digulir). Tanpa `to`, `offset` dihitung dari atas halaman.
- Hasilnya `<nama halaman>-<nama butir>.png`. Gulir yang mentok di akhir halaman tetap `ok`.
- Butir ditulis `fail` tanpa berkas bila selector tidak ditemukan, elemen tujuan tidak ada di layar setelah
  digulir ke sana, atau `offset` lebih dari 0 padahal jendela tidak bisa digulir.
- Nama berkas yang sudah ditulis dalam satu kali jalan (huruf besar/kecil dianggap sama) juga `fail`,
  termasuk dua halaman bernama sama. Berkas pertama dipertahankan.

Batasnya:

- Untuk halaman dengan `clickFirst`, potret layar biasa diambil sebelum digulir supaya popup yang dibuka klik itu
  ikut terpotret. Popup yang menutup saat digulir tetap tidak ada di potret `-full` dan butir `scroll`.
- Bila tombol `clickFirst` ada di bawah layar pertama, halaman ikut tergulir saat tombol diklik. Potret layarnya
  lalu tidak diambil dari atas halaman, dan popup yang menutup saat digulir bisa tidak terpotret.
- Hanya jendela yang digulir. Isi di dalam elemen yang punya gulir sendiri tidak ikut. Di aplikasi seperti
  itu, butir `to` tanpa `offset` yang elemennya sudah tampak sebagian tetap `ok` walau posisinya tidak di
  awal elemen.
- Gulir awal paling banyak 60 layar, dan tunggu jaringan berhenti setelah 5 detik. Di halaman yang sangat
  panjang atau lambat, sebagian isi bisa belum muncul; periksa potretnya.
- Waktu per halaman bertambah sampai sekitar 15 detik, ditambah `settleMs` per butir. Untuk banyak halaman
  atau butir, naikkan `timeoutMs` (bawaan 300000).

```bash
docker run --rm --network <jaringan-app> -v "$PWD":/w -e NODE_PATH=/app/node_modules \
  -e AUDIT_EMAIL="$EMAIL" -e AUDIT_PASSWORD="$PASS" <image-playwright> node /w/capture.cjs /w/config.json
```

Skrip itu juga melaporkan `HORIZONTAL OVERFLOW`, yang langsung jadi temuan. Kalau ada halaman yang
`fail`, perbaiki config-nya lalu jalankan ulang.

### 3. Kompres ke JPG

```bash
docker run --rm --network none --user "$(id -u):$(id -g)" -v "$PWD":/w -w /w --entrypoint sh \
  jrottenberg/ffmpeg:7.1-alpine -c 'for f in raw/*.png; do n=$(basename "$f" .png);
  case "$n" in *-full) continue;; esac;
  ffmpeg -loglevel error -y -i "$f" -vf "scale=min(1280\,iw):-1" -q:v 4 "site/shots/$n.jpg"; done'
```

Total sebaiknya di bawah ±3 MB (sekitar 60–250 KB per gambar).

### 4. Nilai setiap screenshot

Buka **setiap** gambar dengan tool pembaca gambar host (`Read` atau `view_image`). Untuk halaman panjang, lihat juga versi `-full`. Kerjakan
dengan daftar di [references/heuristik.md](references/heuristik.md):

1. Mulai dari pola lintas halaman G1–G8.
2. Untuk setiap halaman, catat 3–8 temuan, masing-masing dengan severity, kalimat yang mengutip label
   asli, usulan konkret, dan koordinat pin (% x/y).
3. Catat juga 1–3 hal yang sudah bagus dan skor 1–10.
4. Keluhan spesifik dari Fikri (mis. "judul di header dan di halaman dobel") wajib dibahas tuntas di
   bagian Ringkasan, lengkap dengan rekomendasi yang tegas.

Kirim update satu baris ke Fikri setelah selesai memotret dan setelah selesai menilai.

### 5. Susun artifact

Salin `assets/contoh-audit-ruang-edit.html` ke `site/audit-<nama-app>.html`, lalu ganti isinya:

| Bagian | Yang diganti |
|---|---|
| `<title>`, `.bar` | nama aplikasi, tanggal, build |
| `:root` + dua blok dark | token aplikasi yang diaudit (warna, font, radius), agar mockup terasa seperti produk aslinya; link Google Fonts disesuaikan |
| Hero ringkasan | verdict satu kalimat, paragraf jujur, daftar "yang sudah bagus" |
| `WIRES` | perbandingan Sekarang/Usulan untuk keluhan utama Fikri |
| `PAGES` | semua halaman: `id, name, group, shot, score, sub, f[], good[]`, plus opsional `mock`, `tall` (screenshot HP panjang), `phone`, `extra[]` |
| `GLOBAL` | pola G1–G8 yang memang ditemukan, dengan `page` contoh dan jumlah halaman |
| `MOCKS` | 3–5 mockup untuk halaman paling penting/terburuk; pakai helper `shell(active, title, toolbar, body)` dan perbarui `NAV` |
| `PRIO` | 3 tahap: cepat dan berdampak besar → menengah → besar, masing-masing dengan perkiraan waktu |
| catatan `.rule-note` | aturan proyek yang memengaruhi usulan |

Mockup memakai data nyata dari screenshot (caption, angka, tanggal). Baris tambahan ditandai
`<span class="ex">contoh</span>`. Setiap mockup punya daftar "Apa yang berubah" dan menyebut temuan mana
yang ditutupnya.

### 6. Cek sekali, lalu publish

```bash
docker run --rm --network none -v "$PWD":/w -e NODE_PATH=/app/node_modules <image-playwright> \
  node /w/check-artifact.cjs /w/site/audit-<nama>.html '#ringkasan' '#halaman-<id>' '#mockup-<id>'
```

Lihat gambar di `chk/`. Lakukan satu putaran perbaikan, lalu publish. Biasanya yang perlu diperbaiki:

- mockup terpotong;
- chip yang meluber;
- semua view tampil sekaligus karena aturan `[hidden]` hilang.

**Claude Code:** publish dengan tool artifact yang ada di sesi (`Artifact`, atau `publish_files` dari
server `claude-artifacts`):

- file HTML-nya sebagai halaman (`index.html`), dan `icon: "checklist"`.
- setiap JPG dipetakan ke `shots/<nama>.jpg`.
- Sebelum publish ulang ke URL yang sama, baca dulu artifact itu bila bukan dari sesi ini.

**Codex** (tidak ada tool artifact): hasil akhirnya folder di disk.

- Salin `site/` ke folder awet yang disebut Fikri. Kalau tidak disebut, pakai
  `docs/audit-ui/<YYYYMMDD>-<nama-app>/` di workspace, bukan di repo aplikasi yang diaudit.
- Template tidak punya kepala dokumen karena biasanya ditambahkan saat publish. Tambahkan baris ini
  di paling atas file HTML supaya huruf dan tata letaknya benar saat dibuka langsung:
  `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">`
- Jangan menyebutnya sudah terbit atau memberi link. Laporkan path file HTML-nya.

### 7. Laporkan ke Fikri

- link artifact (Claude Code) atau path file HTML (Codex);
- skor total dan 3–4 temuan terbesar beserta angkanya;
- rekomendasi tegas untuk keluhan Fikri;
- pernyataan bahwa kode aplikasi tidak diubah;
- hal yang belum terverifikasi;
- tawaran mengerjakan Tahap 1.
