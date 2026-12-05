/* =========================================================================
   auth.js — Login siswa & guru (Supabase Auth + tabel `profiles`)
   Urutan muat di index.html: supabase-js → config.js → auth.js → app.js

   Alur singkat:
   1. app.js memanggil Auth.init(callback) saat halaman siap.
   2. Jika ada sesi tersimpan, profil dimuat dan aplikasi langsung dibuka.
   3. Jika belum, layar masuk/daftar tampil. Setelah berhasil, aplikasi dibuka
      dan callback(profile) dijalankan.

   Peran (siswa/guru) dibaca dari tabel `profiles` di database. Jangan pernah
   memakai user_metadata untuk peran, karena penggunanya bisa mengubahnya.
   ========================================================================= */
(function () {
  'use strict';

  const cfg = window.APP_CONFIG || {};
  const isConfigured =
    typeof cfg.SUPABASE_URL === 'string' &&
    typeof cfg.SUPABASE_ANON_KEY === 'string' &&
    cfg.SUPABASE_URL.startsWith('https://') &&
    !/GANTI/i.test(cfg.SUPABASE_URL + cfg.SUPABASE_ANON_KEY);

  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const MIN_PASSWORD = 8;

  const TAB_BASE = 'py-2 rounded-lg text-sm transition ';
  const TAB_ACTIVE = 'bg-emerald-500 text-slate-950 font-semibold';
  const TAB_IDLE = 'text-slate-300 hover:text-white font-medium';

  const MSG_BASE = 'text-sm rounded-lg px-3 py-2 border ';
  const MSG_STYLE = {
    error: 'bg-rose-950/60 border-rose-500/60 text-rose-100',
    success: 'bg-emerald-950/60 border-emerald-500/60 text-emerald-100',
    info: 'bg-slate-900 border-slate-600 text-slate-200'
  };

  let client = null;      // klien Supabase
  let profile = null;     // { id, nama, kelas, role } setelah login
  let onReady = null;     // dipanggil app.js setelah login berhasil
  let mode = 'login';     // 'login' | 'register'
  let busy = false;
  let signingOut = false;

  const $ = (id) => document.getElementById(id);
  const val = (id) => $(id).value;

  /* ---------------------------------------------------------------------
     Tampilan layar masuk
     --------------------------------------------------------------------- */
  function setMode(next) {
    mode = next;
    const isRegister = next === 'register';

    $('auth-register-fields').classList.toggle('hidden', !isRegister);
    $('auth-submit').textContent = isRegister ? 'Buat akun' : 'Masuk';
    $('auth-password').setAttribute('autocomplete', isRegister ? 'new-password' : 'current-password');

    [['login', 'auth-tab-login'], ['register', 'auth-tab-register']].forEach(([m, id]) => {
      const active = m === next;
      $(id).setAttribute('aria-pressed', String(active));
      $(id).className = TAB_BASE + (active ? TAB_ACTIVE : TAB_IDLE);
    });

    clearMessage();
  }

  function showMessage(text, type) {
    const el = $('auth-message');
    el.className = MSG_BASE + (MSG_STYLE[type] || MSG_STYLE.info);
    el.textContent = text;
  }

  function clearMessage() {
    const el = $('auth-message');
    el.className = 'hidden';
    el.textContent = '';
  }

  // Tampilkan pesan kesalahan isian dan arahkan fokus ke kolom yang salah.
  function fail(fieldId, text) {
    showMessage(text, 'error');
    $(fieldId).focus();
  }

  function setBusy(flag) {
    busy = flag;
    const btn = $('auth-submit');
    btn.disabled = flag;
    btn.textContent = flag ? 'Memproses…' : (mode === 'register' ? 'Buat akun' : 'Masuk');
  }

  function setChecking(flag) {
    $('auth-checking').classList.toggle('hidden', !flag);
    $('auth-form-wrap').classList.toggle('hidden', flag);
  }

  // Tampilkan pemberitahuan yang menghalangi login (konfigurasi / library).
  function showBlockingNotice(text) {
    const box = $('auth-config-warning');
    if (text) box.textContent = text;
    box.classList.remove('hidden');
    $('auth-form-wrap').classList.add('hidden');
  }

  /* ---------------------------------------------------------------------
     Pesan kesalahan berbahasa Indonesia
     --------------------------------------------------------------------- */
  function translateError(err) {
    const code = (err && (err.code || err.error_code)) || '';
    const msg = ((err && err.message) || '').toLowerCase();

    if (code === 'invalid_credentials' || msg.includes('invalid login credentials')) {
      return 'Email atau password salah. Periksa lagi. Kalau lupa password, tanyakan ke gurumu.';
    }
    if (code === 'email_not_confirmed' || msg.includes('email not confirmed')) {
      return 'Emailmu belum dikonfirmasi. Buka kotak masuk emailmu dan klik tautan konfirmasi.';
    }
    if (code === 'user_already_exists' || msg.includes('already registered')) {
      return 'Email ini sudah terdaftar. Pilih “Masuk” dan pakai passwordmu.';
    }
    if (code === 'weak_password' || msg.includes('password should be')) {
      return 'Password terlalu lemah. Pakai minimal ' + MIN_PASSWORD + ' karakter, campuran huruf dan angka.';
    }
    if (code === 'email_address_invalid' || code === 'validation_failed') {
      return 'Format email tidak valid. Contoh: nama@email.com.';
    }
    if (code === 'signup_disabled') {
      return 'Pendaftaran akun sedang ditutup. Hubungi gurumu.';
    }
    if (code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit' || err?.status === 429) {
      return 'Terlalu banyak percobaan. Tunggu beberapa menit, lalu coba lagi.';
    }
    if (code === 'profile_missing') {
      return 'Profil akunmu belum dibuat di database. Hubungi gurumu.';
    }
    if (msg.includes('failed to fetch') || msg.includes('network') || err?.name === 'AuthRetryableFetchError') {
      return 'Tidak bisa terhubung ke server. Periksa koneksi internetmu, lalu coba lagi.';
    }

    console.error('[auth]', err);
    return 'Terjadi kesalahan di server. Coba lagi sebentar lagi.';
  }

  /* ---------------------------------------------------------------------
     Profil & masuk ke aplikasi
     --------------------------------------------------------------------- */
  async function loadProfile(userId) {
    const { data, error } = await client
      .from('profiles')
      .select('id, nama, kelas, role')
      .eq('id', userId)
      .maybeSingle();
    if (error) throw error;
    return data; // null jika barisnya tidak ada
  }

  // Muat profil lalu buka aplikasi. Melempar error jika profil tidak ada.
  async function openWithUser(userId) {
    const p = await loadProfile(userId);
    if (!p) {
      console.error('[auth] Profil tidak ditemukan untuk', userId,
        '— pastikan supabase-schema.sql sudah dijalankan.');
      await client.auth.signOut({ scope: 'local' });
      throw { code: 'profile_missing' };
    }
    enterApp(p);
  }

  function enterApp(p) {
    profile = p;
    const guru = p.role === 'guru';

    $('user-name').textContent = p.nama;
    $('user-kelas').textContent = !guru && p.kelas ? p.kelas : '';
    $('user-role').textContent = guru ? 'Guru' : 'Siswa';
    $('user-bar').classList.remove('hidden');
    $('dev-toggle-wrap').classList.toggle('hidden', !guru); // Dev Mode: hanya guru

    $('auth-screen').style.display = 'none';
    $('app-root').classList.remove('hidden');
    window.scrollTo(0, 0);

    if (typeof onReady === 'function') onReady(p);
  }

  /* ---------------------------------------------------------------------
     Aksi: masuk, daftar, keluar
     --------------------------------------------------------------------- */
  async function login(email, password) {
    setBusy(true);
    try {
      const { data, error } = await client.auth.signInWithPassword({ email, password });
      if (error) throw error;
      await openWithUser(data.user.id);
    } catch (err) {
      showMessage(translateError(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function register({ nama, kelas, email, password }) {
    setBusy(true);
    try {
      // Peran TIDAK dikirim dari sini. Trigger di database selalu membuat
      // profil dengan peran 'siswa'.
      const { data, error } = await client.auth.signUp({
        email,
        password,
        options: { data: { nama, kelas } }
      });
      if (error) throw error;

      // Email sudah terdaftar & konfirmasi email aktif: Supabase tidak
      // memberi error, tetapi daftar identities-nya kosong.
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        setMode('login');
        showMessage('Email ini sudah terdaftar. Masuk dengan passwordmu.', 'error');
        return;
      }

      // Konfirmasi email aktif: akun sudah dibuat, tetapi belum ada sesi.
      if (!data.session) {
        setMode('login');
        showMessage('Akun dibuat. Buka emailmu, klik tautan konfirmasi, lalu masuk.', 'success');
        return;
      }

      await openWithUser(data.user.id);
    } catch (err) {
      showMessage(translateError(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (busy || !client) return;
    clearMessage();

    const email = val('auth-email').trim().toLowerCase();
    const password = val('auth-password');

    if (mode === 'register') {
      const nama = val('auth-nama').trim().replace(/\s+/g, ' ');
      const kelas = val('auth-kelas').trim().replace(/\s+/g, ' ');
      if (nama.length < 3) return fail('auth-nama', 'Tulis nama lengkapmu, minimal 3 huruf.');
      if (!kelas) return fail('auth-kelas', 'Isi kelasmu, misalnya XI-2. Guru cukup menulis “Guru”.');
      if (!EMAIL_RE.test(email)) return fail('auth-email', 'Tulis email yang valid, misalnya nama@email.com.');
      if (password.length < MIN_PASSWORD) {
        return fail('auth-password', 'Password minimal ' + MIN_PASSWORD + ' karakter.');
      }
      await register({ nama, kelas, email, password });
    } else {
      if (!EMAIL_RE.test(email)) return fail('auth-email', 'Tulis email yang valid, misalnya nama@email.com.');
      if (!password) return fail('auth-password', 'Isi passwordmu.');
      await login(email, password);
    }
  }

  async function signOut() {
    signingOut = true;
    try {
      // scope 'local': hanya keluar dari browser ini, bukan dari semua perangkat.
      if (client) await client.auth.signOut({ scope: 'local' });
    } catch (err) {
      console.error('[auth] Gagal keluar:', err);
    }
    location.reload(); // bersihkan seluruh state aplikasi di memori
  }

  /* ---------------------------------------------------------------------
     Pemulihan sesi saat halaman dibuka
     --------------------------------------------------------------------- */
  async function restoreSession() {
    setChecking(true);
    let entered = false;
    try {
      const { data, error } = await client.auth.getSession();
      if (error) throw error;
      if (data.session) {
        await openWithUser(data.session.user.id);
        entered = true;
      }
    } catch (err) {
      showMessage(translateError(err), 'error');
    } finally {
      if (!entered) setChecking(false);
    }
  }

  /* ---------------------------------------------------------------------
     Inisialisasi
     --------------------------------------------------------------------- */
  function bindUI() {
    $('auth-tab-login').addEventListener('click', () => setMode('login'));
    $('auth-tab-register').addEventListener('click', () => setMode('register'));
    $('auth-form').addEventListener('submit', handleSubmit);
    $('auth-toggle-password').addEventListener('click', () => {
      const input = $('auth-password');
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      $('auth-toggle-password').textContent = show ? 'Sembunyikan' : 'Tampilkan';
      $('auth-toggle-password').setAttribute('aria-pressed', String(show));
    });
  }

  function init(readyCallback) {
    onReady = readyCallback;
    bindUI();
    setMode('login');

    if (!isConfigured) {
      showBlockingNotice(); // teks bawaan di HTML menjelaskan cara mengisi config.js
      return;
    }
    if (!window.supabase || typeof window.supabase.createClient !== 'function') {
      showBlockingNotice('Library Supabase gagal dimuat. Periksa koneksi internet, lalu muat ulang halaman.');
      return;
    }

    client = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);

    // Jika sesi berakhir di tab lain, muat ulang supaya kembali ke layar masuk.
    client.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT' && profile && !signingOut) location.reload();
    });

    restoreSession();
  }

  window.Auth = {
    init,
    signOut,
    getProfile: () => profile,
    isGuru: () => !!profile && profile.role === 'guru'
  };
})();
