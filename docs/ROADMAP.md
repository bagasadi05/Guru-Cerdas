# Roadmap Gulir — Portal Guru

> **Kebijakan dokumen (16 Nov 2026):** roadmap ini hanya berisi pekerjaan yang punya
> PRD/plan aktif. Tidak ada tanggal rilis tanpa PRD; entri pindah ke "Selesai" saat
> tercatat di CHANGELOG. Ambisi tanpa komitmen ada di [vision.md](vision.md).
> Roadmap versi lama (Agustus 2026) dihapus — target rilis dan coverage-nya tidak
> pernah tercapai dan tidak sinkron dengan CHANGELOG.

**Terakhir diperbarui:** 21 Desember 2026

---

## Realita saat ini

- **Rilis:** v1.0.0 (1 Sep 2026) → v1.1.0 (20 Sep) → v1.2.0 (27 Sep); rilis Desember tercatat di `public/release-notes.json` (terakhir `2026.12.21`).
- **Produksi:** madrasah awal (MI Al Irsyad Madiun) + guru madrasah Indonesia umum (`guru-cerdas.my.id`).
- **Kualitas terukur (21 Des 2026):** `tsc --noEmit` 0 error; `npm run audit:schema` 🟢 LULUS (85 tabel migrasi sinkron); `eslint src` 0 error / 307 warning (turun dari 517 di Nov → 437 → 307); 3.083+ unit test (termasuk suite `preSaveGradeSummaryModal`); bundle awal 3 halaman terbesar terpangkas 47.6% (`AdminPage` 250→41 KB, `ModulAjarCreatorPage` 457→281 KB, `MassInputPage` 349→231 KB); seluruh 12 migrasi SQL audit 15-menu & Edge Function `telegram-proxy` v14 sudah aktif di Supabase produksi.

## Sedang berjalan (punya PRD/plan)

| Aliran | Sumber | Status | Sisa pekerjaan utama |
|---|---|---|---|
| Plan perbaikan 4 fase (loop-closing, CI gates, struktur) | [reviews/2026-11-16-masukan-strategis.md](reviews/2026-11-16-masukan-strategis.md) §5 | **Fase 1–2 sebagian selesai** | F2 CI gate (LHCI, e2e functional, Trivy) & CSP; F3 refactor akses DB per-domain |
| Perbaikan dashboard | [prd-dashboard-improve.md](prd-dashboard-improve.md) | Selesai secara tata letak (`315b745` + `items-start` semua section) | Usulan §4 (onboarding lanjutan, cache offline dashboard) |
| Input nilai — fase 3–4 | [prd-input-nilai-improve.md](prd-input-nilai-improve.md) §5.7–5.9 | **§5.7 & §5.9 selesai; §5.8 sebagian** | Lanjutan §5.8 memecah prop pass-through `MassInputPageView` per panel mode |
| Ekspor dokumen server-side | [prd-modul-ajar-ekspor-dokumen.md](prd-modul-ajar-ekspor-dokumen.md) | Aktif (.docx & .pdf server-side) + cetak/ekstrak siswa lazy-load | Pembersihan sisa jalur raster legacy (plan F1.8) |
| Analisis akademik | [prd-analisis-akademik-improve.md](prd-analisis-akademik-improve.md) | PRD masih Draft | Finalisasi PRD sebelum eksekusi |

## Antrian infrastruktur

1. CI: audit scripts + LHCI + e2e functional + Trivy blocking (F2.1–F2.5).
2. Keamanan gateway: CSP tanpa `unsafe-inline`, review `--no-verify-jwt` pada Edge Functions tersisa (F2.6–F2.7).
3. Struktur: sentralisasi akses DB per-domain (F3.1–F3.2), satu stack ekspor `src/lib/export/` (F3.5), dan penurunan bertahap sisa 307 ESLint warnings (`no-explicit-any` / `react-refresh`).

## Metrik yang dipantau

| Metrik | Sumber kebenaran | Nilai 21 Des 2026 |
|---|---|---|
| Typecheck | `npx tsc --noEmit` | ✅ 0 error |
| Schema Audit | `npm run audit:schema` | ✅ 🟢 LULUS (0 drift/phantom table) |
| Lint | `eslint src` | 0 error, 307 warning (turun 130 warning dari 437 / turun 210 dari 517) |
| Test | `npx vitest run` | ✅ 3.083+ test lulus |
| Coverage | `vitest --coverage` gate | 8% statements (target bertahap 15% → 25%) |
| Bundle (Top 3 Pages) | `npm run build` | `AdminPage` 41 KB, `MassInputPage` 231 KB, `ModulAjarCreatorPage` 281 KB (`dist/sw.js` 31 KB) |
| Perf / A11y | LHCI (F2.2) | A11y 98–100; Perf ditargetkan ≥ 80 pasca perampingan precache & lazy-load |

## Selesai (2026)

- Desain system & QA Sprint 9 — arsip: [PROJECT_CLOSURE.md](PROJECT_CLOSURE.md)
- Voice Grade M1–M3 — arsip: [fitur-voice-grade.md](fitur-voice-grade.md)
- Hardening DB Okt 2026 + review keamanan `api/` — [reviews/2026-11-16-review-proyek.md](reviews/2026-11-16-review-proyek.md)
- Modul CBT produksi (gambar, audio listening, rumus KaTeX, rotasi token, pratinjau, sinkronisasi manual, kartu bukti ujian, storage RLS `cbt-media`)
- Redesign Portal Siswa & Wali Murid + `ph_schedules` tervalidasi kode akses & rate limit RPC
- Pegangan Rapotan Program Bintang (nilai akademik, sikap, pelanggaran per siswa) + ekspor bulk 1 PDF pelanggaran dengan filter bulan
- Audit & hardening 15 menu (12 migrasi SQL RLS + kunci semester + `telegram-proxy` v14 + perampingan teks UI & fix layout Dashboard)
- Input Penilaian §5.7 (draft semua mode + antrean offline merata) & §5.9 (Ringkasan Kelengkapan Sebelum Simpan) + lazy-load bundle halaman Admin, Modul Ajar, dan Input Penilaian
