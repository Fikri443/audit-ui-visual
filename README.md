# audit-ui-visual

Skill agent untuk mengaudit tampilan sebuah aplikasi web seperti desainer UI/UX: memotret semua menu,
menilai setiap tangkapan layar, lalu menyusun halaman interaktif berisi temuan, skor, dan mockup usulan.
Berjalan di **Claude Code** dan **Codex**.

## Yang dihasilkan

- Tangkapan layar semua menu: desktop, HP, dan mode gelap.
- Temuan per halaman dengan tingkat keparahan, skor 1–10, dan pin di atas gambar.
- Pola masalah lintas halaman, mockup usulan memakai token desain aplikasinya, dan urutan perbaikan.
- Claude Code: terbit sebagai artifact di claude.ai. Codex: folder HTML + `shots/` di disk.

Kode aplikasi yang diaudit tidak diubah.

## Kebutuhan

- Docker. Playwright dan ffmpeg dijalankan di container, tidak dipasang di host.
- Image yang berisi Playwright (mis. `mcr.microsoft.com/playwright:<versi>`) dan
  `jrottenberg/ffmpeg:7.1-alpine`.
- Aplikasi yang diaudit sudah berjalan dan bisa dijangkau dari container.

## Pasang

```bash
git clone https://github.com/Fikri443/audit-ui-visual.git
cd audit-ui-visual

# Claude Code
cp -R skills/audit-ui-visual ~/.claude/skills/

# Codex
cp -R skills/audit-ui-visual ~/.agents/skills/
```

Mulai sesi baru setelah memasang supaya skill terbaca.

## Pakai

- Claude Code: `/audit-ui-visual <alamat atau nama aplikasi>`
- Codex: `$audit-ui-visual <alamat atau nama aplikasi>`

Di Codex, sandbox harus diberi akses jaringan supaya bisa memakai Docker, misalnya:

```bash
codex exec -s workspace-write -c sandbox_workspace_write.network_access=true '$audit-ui-visual <alamat>'
```

Skill juga terpicu oleh permintaan biasa seperti "cek tampilannya" atau "audit UI/UX aplikasi ini".

Akun login untuk aplikasi yang diaudit diberikan lewat variabel lingkungan `AUDIT_EMAIL` dan
`AUDIT_PASSWORD`. Jangan menulisnya di berkas mana pun.

## Isi

| Berkas | Guna |
|---|---|
| `skills/audit-ui-visual/SKILL.md` | langkah kerja dan aturan |
| `skills/audit-ui-visual/references/heuristik.md` | daftar periksa, tingkat keparahan, cara memberi skor |
| `skills/audit-ui-visual/scripts/capture.cjs` | memotret halaman lewat Playwright |
| `skills/audit-ui-visual/scripts/check-artifact.cjs` | memeriksa halaman hasil sebelum diserahkan |
| `skills/audit-ui-visual/assets/contoh-audit-ruang-edit.html` | contoh hasil jadi, dipakai sebagai template |
