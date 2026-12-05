# Simulasi Praktikum Titrasi Asam-Basa

Lab virtual titrasi asam-basa untuk Kimia Fase F, SMAN 2 Kepulauan Selayar. Versi ini menambahkan login untuk siswa dan guru memakai Supabase.

## Isi folder

| File | Fungsi |
|---|---|
| `index.html` | Kerangka halaman: layar masuk dan seluruh isi aplikasi |
| `style.css` | Gaya khusus (dipisah dari `index.html`) |
| `app.js` | Logika simulasi, kuis, LKPD, dan Dev Mode |
| `auth.js` | Masuk, daftar, keluar, dan pemuatan peran |
| `config.js` | URL dan anon key Supabase (diisi sendiri) |
| `supabase-schema.sql` | Tabel `profiles`, trigger, dan aturan keamanan (RLS) |
| `sampul.png` | Gambar sampul |

## Pengaturan (sekali saja)

1. **Buat project Supabase** di supabase.com. Paket gratis cukup.
2. **Jalankan SQL.** Dashboard → SQL Editor → New query, tempel isi `supabase-schema.sql`, lalu Run. Aman dijalankan ulang.
3. **Isi `config.js`.** Dashboard → Project Settings → API. Salin *Project URL* dan kunci *anon* (atau *publishable*).
4. **Atur email untuk kelas.** Authentication → Sign In / Providers → Email (nama menu bisa sedikit berbeda).
   - Matikan **Confirm email** supaya siswa langsung bisa masuk setelah mendaftar. Batas pengiriman email bawaan Supabase sangat kecil, jadi satu kelas yang mendaftar bersamaan akan terblokir bila konfirmasi tetap aktif (kecuali memakai SMTP sendiri).
   - Konsekuensinya, email tidak diverifikasi.
5. **Jadikan akun guru.** Guru mendaftar lewat form seperti biasa (kolom kelas diisi "Guru"). Lalu jalankan di SQL Editor, dengan email guru yang sebenarnya:

   ```sql
   update public.profiles
   set role = 'guru'
   where id = (select id from auth.users where email = 'guru@contoh.com');
   ```

   Setelah itu guru memuat ulang halaman.
6. **Buka lewat http(s)**: GitHub Pages, Netlify, atau server lokal (`python3 -m http.server`). Membuka file langsung (`file://`) tidak disarankan.

## Cara kerja singkat

- Siswa mendaftar sendiri dan otomatis berperan `siswa`. Peran `guru` hanya bisa diberikan lewat SQL Editor, tidak bisa dari form maupun API.
- Tombol Dev Mode (berisi kunci jawaban) hanya muncul untuk guru.
- Nama dan kelas di LKPD diambil dari akun dan terkunci untuk siswa.
- Data praktikum di browser disimpan per akun (`sman2selayar_titrasi_v1_<id akun>`), jadi komputer lab yang dipakai bergantian tidak tercampur.

## Catatan keamanan dan batasan

- Anon key memang boleh ada di browser. Yang melindungi data adalah Row Level Security di database. Jangan pernah menaruh kunci `service_role` atau secret di front-end.
- Kunci jawaban kuis dan nilai asli sampel Uji Kadar masih ada di kode JavaScript, jadi siswa yang membuka DevTools bisa melihatnya. Menyembunyikannya sungguhan butuh penilaian di server.
- Nama dan kelas yang terkunci di LKPD baru terkunci di tampilan. Identitas yang dipercaya dari server berlaku setelah hasil disimpan ke database (tahap berikutnya).
- Belum ada fitur "lupa password". Sementara, atur ulang lewat Dashboard → Authentication → Users.
- Data lokal lama (kunci `sman2selayar_titrasi_v1`) tidak dipindahkan ke akun mana pun.

## Tahap berikutnya

1. Simpan skor kuis, hasil Uji Kadar, dan LKPD ke database.
2. Dashboard guru (daftar siswa per kelas, nilai, ekspor rekap).
