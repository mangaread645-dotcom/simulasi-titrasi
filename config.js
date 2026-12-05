/* =========================================================================
   config.js — Pengaturan koneksi Supabase

   Ambil nilainya di Supabase Dashboard → Project Settings → API:
   - SUPABASE_URL      : "Project URL"
   - SUPABASE_ANON_KEY : kunci "anon" (atau "publishable"). Kunci ini memang
                         dipakai di browser; data tetap aman karena dilindungi
                         Row Level Security di database.

   JANGAN PERNAH menaruh kunci "service_role" / "secret" di file ini.
   ========================================================================= */
window.APP_CONFIG = {
  SUPABASE_URL: "https://jtoyotjsdcxcqoungpzp.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_rP8TPoYo2CeDCjteclbV2Q_Z6Wvbnm8",
};
