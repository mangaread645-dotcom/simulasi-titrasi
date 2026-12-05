-- =========================================================================
-- Simulasi Titrasi — skema Supabase, Fase 1 (login & peran)
--
-- Cara pakai: Supabase Dashboard → SQL Editor → New query → tempel seluruh
-- isi file ini → Run. Aman dijalankan ulang.
--
-- Yang dibuat:
--   1. Tabel public.profiles (satu baris per akun: nama, kelas, peran)
--   2. Trigger: profil dibuat otomatis saat akun baru mendaftar,
--      peran SELALU 'siswa'
--   3. Row Level Security: siswa hanya membaca profilnya sendiri,
--      guru membaca semua profil
--   4. Hak akses per kolom: peran tidak bisa diubah lewat API sama sekali
--      (hanya lewat SQL Editor, lihat bagian 5)
-- =========================================================================


-- 1) Tabel profil -------------------------------------------------------
create table if not exists public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  nama       text not null check (char_length(nama) between 1 and 100),
  kelas      text check (kelas is null or char_length(kelas) <= 30),
  role       text not null default 'siswa' check (role in ('siswa', 'guru')),
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;


-- 2) Fungsi bantu: apakah pengguna saat ini guru? -----------------------
-- security definer + search_path kosong: aman dipakai di kebijakan RLS
-- pada tabel yang sama tanpa membuat rekursi.
create or replace function public.is_guru()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'guru'
  );
$$;

revoke execute on function public.is_guru() from public, anon;
grant  execute on function public.is_guru() to authenticated;


-- 3) Trigger: buat profil otomatis saat akun baru dibuat ----------------
-- Nama dan kelas diambil dari formulir pendaftaran. Peran SELALU 'siswa';
-- nilai "role" apa pun yang dikirim dari browser diabaikan.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, nama, kelas, role)
  values (
    new.id,
    left(coalesce(nullif(btrim(new.raw_user_meta_data ->> 'nama'), ''), 'Tanpa nama'), 100),
    left(nullif(btrim(new.raw_user_meta_data ->> 'kelas'), ''), 30),
    'siswa'
  );
  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();


-- 4) Hak akses & kebijakan RLS ------------------------------------------
-- Hak akses tingkat tabel/kolom. Pengguna yang sudah login hanya boleh:
--   - membaca (dibatasi lagi oleh RLS di bawah)
--   - mengubah kolom nama & kelas (dan itu pun hanya guru, lewat RLS)
-- Tidak ada INSERT/DELETE dari browser, dan kolom "role" tidak bisa diubah.
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (nama, kelas) on public.profiles to authenticated;

drop policy if exists "profil: baca milik sendiri" on public.profiles;
create policy "profil: baca milik sendiri"
  on public.profiles for select to authenticated
  using ((select auth.uid()) = id);

drop policy if exists "profil: guru baca semua" on public.profiles;
create policy "profil: guru baca semua"
  on public.profiles for select to authenticated
  using ((select public.is_guru()));

drop policy if exists "profil: guru ubah nama dan kelas" on public.profiles;
create policy "profil: guru ubah nama dan kelas"
  on public.profiles for update to authenticated
  using ((select public.is_guru()))
  with check ((select public.is_guru()));


-- 5) Menjadikan seseorang guru (jalankan manual) ------------------------
-- Guru mendaftar lewat formulir seperti biasa (menjadi 'siswa' dulu).
-- Lalu jalankan perintah di bawah, ganti emailnya, dan hapus tanda "--":
--
-- update public.profiles
-- set role = 'guru'
-- where id = (select id from auth.users where email = 'guru@contoh.com');
--
-- Untuk mengecek hasilnya:
-- select p.nama, p.kelas, p.role, u.email
-- from public.profiles p join auth.users u on u.id = p.id
-- order by p.created_at desc;
