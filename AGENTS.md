<!-- memory v2 -->
# Portal Guru — Memory

## Skill Utama (SELALU AKTIF)

Di awal **SETIAP tugas**, aktivasi skill `portal-guru` (via `activate_skill`) dan `agy-fast` (via `lookup_skill` / `/agy-fast`).
- `portal-guru`: playbook gabungan konvensi project + workflow universal (quality gates, security, docs, routing skill bawaan).
- `agy-fast`: tool routing, latency hygiene, dan batched CLI (`outline`/`search`/`slice`/`edit`/`check`) untuk pencarian multi-file, file besar (`>800` baris), edit atomic multi-file, dan check paralel dengan output ringkas.
Jika salah satu tidak auto-load, muat manual sebelum menjawab/menulis kode (jika skill tidak tersedia di environment, lanjut tanpa gagal).

## Startup Ritual

1. `/portal-guru` + `/agy-fast` — muat playbook utama & tool routing hemat konteks
2. Review perubahan: `rtk git diff --stat`
3. Quality gate: `rtk tsc` → `rtk lint` → `rtk npm test`
4. Update docs jika ada perubahan
5. Security scan dasar

(Pesan mendesak → jawab dulu, ritual sesudah. Skill error/skip → lanjut langkah berikutnya.)

## Pointer Cepat

> **Catatan (16 Nov 2026):** folder `.claude/skills/` dan `.agents/skills/` berada di
> `.gitignore` — hanya ada di mesin ini, tidak ada di clone bersih. Pointer di bawah
> hanya valid lokal; istilah kanonik & peta modul sekarang ada di `docs/CONTEXT.md`
> (ter-track di repo).

- Arsitektur & konvensi → `references/project-guide.md` (dalam skill portal-guru)
- Supabase & RLS Security → `.claude/skills/supabase` & `supabase-postgres-best-practices`
- Clean Architecture & Refactoring → `.claude/skills/clean-architecture` & `kent-beck-style`
- React Performance & Optimization → `.claude/skills/vercel-react-best-practices`
- TanStack Query Caching & Mutations → `.claude/skills/tanstack-query-best-practices`
- Playwright E2E Testing → `.claude/skills/playwright-skill`
- Dokumen Office & Export (DOCX, XLSX, PDF) → `.claude/skills/docx`, `xlsx`, `pdf`
- Offline PWA & Sync Strategy → `.claude/skills/offline-pwa-sync` & `pwa-expert`
- Perintah → `references/commands.md`
- Graphify → `references/graphify.md`
- CI/CD → `references/ci-cd.md`
- Pertanyaan produk Command Code → skill `command-code-knowledge`
- Ubah settings → `cmdc config set <key> <value> --scope user|project`

## Bahasa

Code & komentar dalam Bahasa Inggris. Dokumentasi & teks user-facing dalam Bahasa Indonesia.

## Environment & Shell Guardrails (Windows)

- **PowerShell Separator:** Gunakan `;` (titik koma) sebagai pemisah perintah berurutan di PowerShell, bukan `&&` (PowerShell 5.1 tidak mendukung operator `&&`).
- **Line Endings (CRLF vs LF):** Saat menggunakan `edit_file` pada workspace Windows, pastikan baris target dinormalisasi (`\r\n` -> `\n`) untuk menghindari kegagalan *exact character match*.

## Anti-Plenger Coding Rules (Wajib Dipatuhi)

1. **Baca Dulu Sebelum Ubah (No Blind Edits)**
   - Selalu baca file target, consumer/caller terkait, dan `docs/CONTEXT.md` sebelum menulis kode.
   - Jangan pernah menebak nama tabel, kolom DB, signature RPC, atau path file — verifikasi langsung di `src/services/database.types.ts`, kode sumber, atau MCP Supabase.
2. **Type Safety Ketat (No `any`, No Silent Drift)**
   - Dilarang menambah `any`, `@ts-ignore`, atau `@ts-expect-error` baru untuk membungkam error.
   - Setiap perubahan pada `src/services/database.types.ts` atau migrasi SQL **wajib** diikuti `npx tsc --noEmit` dan `npm run audit:schema` agar mismatch di service maupun fixture test langsung tertangkap.
3. **Verifikasi Nyata Sebelum Klaim "Selesai"**
   - Dilarang menyatakan tugas selesai sebelum menjalankan dan melihat hasil lolos dari: `npx tsc --noEmit`, `npx eslint <file-terubah> --max-warnings=-1`, dan unit test yang relevan.
   - Untuk perubahan routing, styling, config, atau bundle, wajib verifikasi `npm run build`.
   - Jika ada test/check yang gagal (termasuk pre-existing), laporkan secara jujur — jangan disembunyikan atau dilewati diam-diam.
4. **Disiplin Arsitektur & Scope Minimal**
   - Patuhi batas modul di `docs/CONTEXT.md`: `src/components/ui/` **0 pengecualian** dilarang impor `supabase`; offline write hanya lewat `functionalQueue.addToQueue`; tanggal sekolah pakai `schoolDate()` (WIB); endpoint `api/` wajib guard (`authenticateRequest`, rate limiter, origin check).
   - Ubah hanya yang relevan dengan tugas — hindari refactor melebar atau menghapus komentar/kode yang tidak terkait.
5. **Supabase & Keamanan**
   - Sebelum menerapkan migrasi atau mengubah RLS, cek dulu `list_migrations` / schema live agar tidak terjadi duplikasi atau drift antara repo dan DB.
   - Tabel baru wajib `ENABLE ROW LEVEL SECURITY` + policy `TO authenticated` + InitPlan `(SELECT auth.uid())`; fungsi `SECURITY DEFINER` wajib `SET search_path = public, pg_temp`.
   - Jangan pernah hardcode, print, atau commit API key/token, dan jangan pernah menaruh secret di variabel `VITE_*`.
6. **Komunikasi Jujur & Bahasa Indonesia**
   - Penjelasan ke user selalu dalam **Bahasa Indonesia** yang ringkas dan to-the-point (kode & komentar tetap Bahasa Inggris).
   - Jika ada konflik antara permintaan, dokumentasi, dan kondisi kode/DB live — tunjukkan kontradiksinya secara eksplisit, jangan berasumsi diam-diam.

<!-- antislop:start -->
## antislop
For UI, copy, people, mobile layout, or code comments work, read `.agents/skills/antislop/SKILL.md` (core) and then the skill for the task:
- UI / visual: `.agents/skills/antislop-ui/SKILL.md`
- Copy & text: `.agents/skills/antislop-copywriting/SKILL.md`
- People: `.agents/skills/antislop-human/SKILL.md`
- Mobile / responsive: `.agents/skills/antislop-layoutmobile/SKILL.md`
- Code comments: `.agents/skills/antislop-code/SKILL.md`
Before starting, ask the user when antislop applies: during the work, or after it is done.
<!-- antislop:end -->
