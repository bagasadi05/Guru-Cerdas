# Roadmap Gulir — Portal Guru

> **Kebijakan dokumen (16 Nov 2026):** roadmap ini hanya berisi pekerjaan yang punya
> PRD/plan aktif. Tidak ada tanggal rilis tanpa PRD; entri pindah ke "Selesai" saat
> tercatat di CHANGELOG. Ambisi tanpa komitmen ada di [vision.md](vision.md).
> Roadmap versi lama (Agustus 2026) dihapus — target rilis dan coverage-nya tidak
> pernah tercapai dan tidak sinkron dengan CHANGELOG.

**Terakhir diperbarui:** 23 Desember 2026

---

## Realita saat ini

- **Rilis:** v1.0.0 (1 Sep 2026) → v1.1.0 (20 Sep) → v1.2.0 (27 Sep); rilis Desember tercatat di `public/release-notes.json` (terakhir `2026.12.21`).
- **Produksi:** madrasah awal (MI Al Irsyad Madiun) + guru madrasah Indonesia umum (`guru-cerdas.my.id`).
- **Kualitas terukur (23 Des 2026):** `tsc --noEmit` 0 error; `npm run audit:schema` 🟢 LULUS (85 tabel migrasi sinkron); `eslint .` 0 error / **194 warning** (`src/`: 191, turun dari 517 → 437 → 307 → 194) dengan CI ratchet `--max-warnings=194`; **3.096+ unit test** (termasuk 4 suite komponen produksi baru: `portalAttendanceTab`, `importPreviewModal`, `telegramNotificationTab`, `cbtTabs`); bundle awal halaman berat terpangkas signifikan (`ParentPortalPage` 189→77 KB, `PerangkatAjarPage` 252→137 KB, `ExtracurricularPage` 201→54 KB, `CbtDashboardPage` 124→61 KB, `AdminPage` 250→41 KB, `ModulAjarCreatorPage` 457→281 KB, `MassInputPage` 349→231 KB); seluruh 8 Edge Functions teraudit & `dispatch-push` terdokumentasi di `supabase/config.toml`.

## Sedang berjalan (punya PRD/plan)

| Aliran | Sumber | Status | Sisa pekerjaan utama |
|---|---|---|---|
| Plan perbaikan 4 fase (loop-closing, CI gates, struktur) | [reviews/2026-11-16-masukan-strategis.md](reviews/2026-11-16-masukan-strategis.md) §5 | **Fase 1–2 sebagian selesai (CI ratchet & audit Edge Functions selesai)** | F2 LHCI & Trivy & CSP tanpa `unsafe-inline`; F3 refactor akses DB per-domain |
| Perbaikan dashboard | [prd-dashboard-improve.md](prd-dashboard-improve.md) | Selesai secara tata letak (`315b745` + `items-start` semua section) | Usulan §4 (onboarding lanjutan, cache offline dashboard) |
| Input nilai — fase 3–4 | [prd-input-nilai-improve.md](prd-input-nilai-improve.md) §5.7–5.9 | **§5.7, §5.8 & §5.9 selesai** (`MassInputPageView` 606→248 baris + `MassInputWorkArea`) | Opsional: pemecahan lanjutan per sub-mode bila fitur baru ditambah |
| Ekspor dokumen server-side | [prd-modul-ajar-ekspor-dokumen.md](prd-modul-ajar-ekspor-dokumen.md) | Aktif (.docx & .pdf server-side) + cetak/ekstrak siswa lazy-load | Pembersihan sisa jalur raster legacy (plan F1.8) |
| Analisis akademik | [prd-analisis-akademik-improve.md](prd-analisis-akademik-improve.md) | PRD masih Draft | Finalisasi PRD sebelum eksekusi |

## Antrian infrastruktur

1. CI: LHCI + Trivy blocking (F2.2, F2.5) — `tsc`, `eslint --max-warnings=194`, `audit:schema/dead/mocks`, `vitest`, `build`, dan `e2e-functional` sudah aktif di `.github/workflows/ci.yml`.
2. Keamanan gateway: CSP tanpa `unsafe-inline` (F2.6) — audit auth 8 Edge Functions & dokumentasi `verify_jwt = false` pada `dispatch-push` selesai (F2.7).
3. Struktur: sentralisasi akses DB per-domain (F3.1–F3.2), satu stack ekspor `src/lib/export/` (F3.5), dan penurunan bertahap sisa 194 ESLint warnings (`no-explicit-any` / `react-refresh`).

## Metrik yang dipantau

| Metrik | Sumber kebenaran | Nilai 23 Des 2026 |
|---|---|---|
| Typecheck | `npx tsc --noEmit` | ✅ 0 error |
| Schema Audit | `npm run audit:schema` | ✅ 🟢 LULUS (0 drift/phantom table) |
| Lint | `npx eslint . --max-warnings=194` | ✅ 0 error, 194 warning (ratchet aktif di CI; turun 113 dari 307 / turun 323 dari 517) |
| Test | `npx vitest run` | ✅ 3.096+ test lulus (270 file test) |
| Coverage | `vitest --coverage` gate | 8% statements (target bertahap 15% → 25%) |
| Bundle (Halaman Berat) | `npm run build` | `AdminPage` 41 KB, `ExtracurricularPage` 54 KB, `CbtDashboardPage` 61 KB, `ParentPortalPage` 77 KB, `PerangkatAjarPage` 137 KB, `MassInputPage` 231 KB, `ModulAjarCreatorPage` 281 KB |
| Perf / A11y | LHCI (F2.2) | A11y 98–100; Perf ditargetkan ≥ 80 pasca perampingan precache & lazy-load |

## Selesai (2026)

- Desain system & QA Sprint 9 — arsip: [PROJECT_CLOSURE.md](PROJECT_CLOSURE.md)
- Voice Grade M1–M3 — arsip: [fitur-voice-grade.md](fitur-voice-grade.md)
- Hardening DB Okt 2026 + review keamanan `api/` — [reviews/2026-11-16-review-proyek.md](reviews/2026-11-16-review-proyek.md)
- Modul CBT produksi (gambar, audio listening, rumus KaTeX, rotasi token, pratinjau, sinkronisasi manual, kartu bukti ujian, storage RLS `cbt-media`)
- Redesign Portal Siswa & Wali Murid + `ph_schedules` tervalidasi kode akses & rate limit RPC
- Pegangan Rapotan Program Bintang (nilai akademik, sikap, pelanggaran per siswa) + ekspor bulk 1 PDF pelanggaran dengan filter bulan
- Audit & hardening 15 menu (12 migrasi SQL RLS + kunci semester + `telegram-proxy` v14 + perampingan teks UI & fix layout Dashboard)
- Input Penilaian §5.7 (draft semua mode + antrean offline merata), §5.8 (`MassInputPageView` 606→248 baris via `MassInputWorkArea` & `massInputViewTypes`), & §5.9 (Ringkasan Kelengkapan Sebelum Simpan)
- Performa & modularisasi halaman berat (`ParentPortalPage`, `PerangkatAjarPage`, `ExtracurricularPage`, `CbtDashboardPage` — total -435.8 KB bundle awal)
- Hardening kualitas & keamanan: 17 file bebas `explicit-any` (ESLint 307→194 + CI ratchet `--max-warnings=194`), audit 8 Edge Functions + dokumentasi `supabase/config.toml`, dan 4 suite unit test komponen produksi baru
