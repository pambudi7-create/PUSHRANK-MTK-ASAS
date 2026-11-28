# PUSH RANK MTK: Panduan Pemasangan (GitHub Pages + GAS)

Isi folder:

```
backend/Code.gs        -> ditempel ke Apps Script (spreadsheet baru)
frontend/index.html    -> diunggah ke GitHub
frontend/style.css
frontend/app.js
frontend/config.js     -> isi URL Web App GAS di sini
```

## 1. Backend (Google Apps Script)

1. Buat **Google Spreadsheet baru**, beri nama misalnya `PUSH RANK MTK - ASAS`.
2. Menu **Extensions > Apps Script**. Hapus isi `Code.gs`, lalu tempel seluruh isi `backend/Code.gs`. Simpan.
3. Di toolbar, pilih fungsi **`setupAplikasi`**, lalu klik **Run**. Izinkan aksesnya (Advanced > Go to ... > Allow).
   Fungsi ini membuat sheet `Daftar_Ujian`, `Soal`, `Sesi`, `Hasil`, dan `Log_Login`, berikut 1 contoh kuis.
4. **PIN guru**: buka **Project Settings (ikon roda gigi) > Script Properties**. Ubah nilai `TEACHER_PIN`
   (bawaannya `SAINTARA`). PIN ini hanya tersimpan di server, tidak terlihat di GitHub.
5. Klik **Deploy > New deployment > Web app**:
   - Execute as: **Me**
   - Who has access: **Anyone**
   Lalu klik Deploy dan salin **Web app URL** (berakhiran `/exec`).

> Kalau Code.gs diubah lagi nanti: **Deploy > Manage deployments > ✏️ Edit > Version: New version > Deploy**.
> Dengan cara ini URL-nya tetap sama.

## 2. Mengisi soal

**Daftar_Ujian**

| ID_Ujian | Judul | Target_Kelas | Status | Max_Tampil_Leaderboard |
|---|---|---|---|---|
| ASAS1 | Latihan ASAS Matematika | ALL *(atau `7A,7B`)* | AKTIF | 20 *(kosong = boleh "Semua")* |

**Soal** (satu baris = satu soal)

| A ID_Ujian | B No | C Soal | D Gambar_Soal | E Opsi_A | F Gambar_A | G Opsi_B | H Gambar_B | I Opsi_C | J Gambar_C | K Opsi_D | L Gambar_D | **M Kunci** |
|---|---|---|---|---|---|---|---|---|---|---|---|---|

- **Kunci** diisi `A`, `B`, `C`, atau `D`. Jika kosong, dianggap **A**.
- Rumus memakai MathJax, misalnya `$\frac{1}{2}$`.
- Gambar boleh berupa link share Google Drive biasa (otomatis diubah), dengan syarat file di-share "Anyone with the link".
- Setelah mengubah soal, tunggu sekitar 10 menit (soal di-cache), atau ganti ID_Ujian.
- **Jangan ubah soal/urutan setelah siswa mulai mengerjakan**, karena urutan opsi acak setiap siswa sudah dikunci per nomor soal.

Sheet `Sesi`, `Hasil`, dan `Log_Login` terisi otomatis. Jangan diubah manual. Gunakan Mode Guru.

## 3. Frontend (GitHub Pages)

1. Buka `frontend/config.js`, lalu ganti `API_URL` dengan Web App URL dari langkah 1.5.
2. Di GitHub: **New repository**, misalnya `push-rank-mtk`, dengan setelan **Public**.
3. **Add file > Upload files**: unggah keempat file di folder `frontend/` (index.html, style.css, app.js, config.js)
   langsung di akar repo (bukan di dalam folder). Lalu klik **Commit changes**.
4. **Settings > Pages > Source: Deploy from a branch > Branch: main / (root) > Save**.
5. Tunggu 1–2 menit. Alamat siswa: `https://USERNAME.github.io/push-rank-mtk/`.

## 4. Cara pakai

**Siswa**: pilih kelas, absen, tulis nama lengkap, pilih kuis, lalu klik Masuk, kemudian konfirmasi "Ya, ini benar saya".
- Setiap jawaban dikunci, langsung muncul pop up benar/salah. Klik **Lanjut** untuk pindah ke soal berikutnya.
- Kalau HP mati/ter-refresh, buka lagi alamatnya di **HP & browser yang sama**. Sesi otomatis berlanjut, jawaban dan urutan opsi tetap sama.
- Kalau absen sudah dipakai dari HP lain, login ditolak dan muncul tombol WhatsApp ke Bapak.

**Guru**: klik ikon 🔒 kecil di sebelah judul aplikasi, lalu masukkan PIN.
- **👥 Siswa**: cari nama, filter kelas/status, urutkan. Ada dua tombol per siswa:
  - **🔓 Izinkan Login Lagi**: siswa bisa masuk dari HP mana pun dan **melanjutkan** jawaban lamanya.
  - **🗑️ Hapus Jawaban**: sesi dan hasil dihapus, siswa **mulai dari awal** (opsi diacak ulang).
  - Penanda **⚠️ Nx login ditolak** muncul jika ada orang lain yang mencoba memakai absen itu.
- **🕵️ Log Login**: daftar upaya login yang ditolak. Nama yang diketik **berbeda** dari pemilik absen ditandai merah
  (kemungkinan memakai absen teman). Log lengkap juga ada di sheet `Log_Login`.
- **📺 Proyektor**: papan peringkat besar, auto-refresh setiap 10 detik, dengan opsi tampilkan/sembunyikan jumlah benar.

## 5. Aturan peringkat

Urutan berdasarkan **jumlah jawaban benar**. Jika sama, yang **lebih dulu** mencapai jumlah benar itu berada di atas.
Siswa hanya melihat **rank, nama, dan kelas** (tanpa skor). Siswa yang masih mengerjakan juga ikut tampil.

## 6. Kalau ada masalah

| Gejala | Solusi |
|---|---|
| "URL API belum diisi" | Isi `API_URL` di config.js lalu upload ulang |
| "Koneksi ke server gagal" | Pastikan deploy **Anyone**, URL berakhiran `/exec`, lalu buat versi baru setelah mengubah Code.gs |
| Perubahan GitHub belum muncul | Tunggu 1–2 menit, lalu refresh dengan Ctrl+Shift+R |
| Gambar tidak muncul | Pastikan file Drive di-share "Anyone with the link" |
