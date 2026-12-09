-- =============================================================================
-- Migration: 20261209194000_update_nisn_kelas_3a
-- Tanggal  : 2026-12-09
-- Tujuan   : Memperbarui data NISN untuk seluruh 30 siswa Kelas 3A
--            berdasarkan dokumen resmi Absen Siswa.xlsx.
-- Sifat    : IDEMPOTENT (aman dijalankan berulang kali di Supabase SQL Editor).
-- =============================================================================

DO $$
DECLARE
    v_class_id UUID;
    v_updated_count INT := 0;
    v_matched_count INT := 0;
    v_missing_names TEXT;
    rec RECORD;
BEGIN
    -- Cari class_id untuk Kelas 3A yang masih aktif
    SELECT id INTO v_class_id
    FROM public.classes
    WHERE deleted_at IS NULL
      AND UPPER(REGEXP_REPLACE(TRIM(name), '\s+', '', 'g')) IN ('3A', 'KELAS3A')
    ORDER BY created_at DESC
    LIMIT 1;

    IF v_class_id IS NULL THEN
        RAISE EXCEPTION 'Kelas 3A tidak ditemukan pada tabel public.classes (deleted_at IS NULL).';
    END IF;

    -- Data resmi 30 siswa Kelas 3A (NISN sebagai TEXT agar leading zero terjaga)
    CREATE TEMP TABLE tmp_nisn_3a (
        student_name TEXT NOT NULL,
        nisn TEXT NOT NULL
    ) ON COMMIT DROP;

    INSERT INTO tmp_nisn_3a (student_name, nisn) VALUES
        ('ADHYASTHA ALSYAZANI', '3171926122'),
        ('ADZKIYAH HAURA AL SASABILA', '3184424977'),
        ('AIYRA AZZAHWA ANANTA PUTRI', '3175934635'),
        ('ALI ZEYHAN ARASTYA', '3182324650'),
        ('AYRA MECCA AYUNDHA', '3175417496'),
        ('AZRI HENDRO RAMADHAN', '3173685163'),
        ('BENING EMBUN PUTRI WIDJAYA', '0171798699'),
        ('BINTANG ALKHALIFI', '3187473166'),
        ('BRIAN ARDANA AKIO', '3171278834'),
        ('DELISHA BINTANG ALMAHYRA', '3173838599'),
        ('FATHIYA ZAREEN MAHESWARI', '3189500343'),
        ('GHANIA ROXANNE FAHMIDA ILMI', '3174375454'),
        ('IBROHIM', '3189767797'),
        ('IQBAL BAYHAQI', '3188019605'),
        ('KHALAF DZAKWA ADFERIO ZAINUDDIN', '3180977485'),
        ('KINANTHI ASSHAKINA IMTIHANI', '3172139106'),
        ('MAGIKA ADHYASTHA HAVIE', '3183325129'),
        ('MOHAMMAD ALIYYURRAHMAN', '3175778873'),
        ('MUHAMMAD AZKA ARDIAN PRADANA', '3178448537'),
        ('MUHAMMAD GIBRAN AL GHAZALI', '3176036867'),
        ('NAFIZA HANUM PUTRI RAMADANI', '3187761090'),
        ('NAISHA ALMAHYRA WARDANA', '3171168378'),
        ('NAYYARA UFAIRA RAHMATTOMO', '3172075393'),
        ('NESLIHAN KAMILLA SHANUM', '3184407248'),
        ('R. KRISNA YUMA WIJAYA', '3170367692'),
        ('RAFFASYA AL FATIH', '3184380803'),
        ('RAFFASYA ARKA MAHARDIKA', '3175283836'),
        ('RIS ZAKI ATTHARIQ', '3182230624'),
        ('SHAQUEENA PEVITA AZKADINA', '3171872946'),
        ('SHAQUILANO ZIDAN EL SABIAN', '3177209524');

    -- Update NISN siswa Kelas 3A berdasarkan nama yang dinormalisasi
    WITH matched AS (
        UPDATE public.students s
        SET nisn = t.nisn
        FROM tmp_nisn_3a t
        WHERE s.class_id = v_class_id
          AND s.deleted_at IS NULL
          AND UPPER(REGEXP_REPLACE(TRIM(s.name), '\s+', ' ', 'g')) = UPPER(REGEXP_REPLACE(TRIM(t.student_name), '\s+', ' ', 'g'))
          AND s.nisn IS DISTINCT FROM t.nisn
        RETURNING s.id
    )
    SELECT COUNT(*) INTO v_updated_count FROM matched;

    SELECT COUNT(*) INTO v_matched_count
    FROM public.students s
    JOIN tmp_nisn_3a t
      ON UPPER(REGEXP_REPLACE(TRIM(s.name), '\s+', ' ', 'g')) = UPPER(REGEXP_REPLACE(TRIM(t.student_name), '\s+', ' ', 'g'))
    WHERE s.class_id = v_class_id
      AND s.deleted_at IS NULL;

    SELECT STRING_AGG(t.student_name, ', ' ORDER BY t.student_name)
    INTO v_missing_names
    FROM tmp_nisn_3a t
    WHERE NOT EXISTS (
        SELECT 1
        FROM public.students s
        WHERE s.class_id = v_class_id
          AND s.deleted_at IS NULL
          AND UPPER(REGEXP_REPLACE(TRIM(s.name), '\s+', ' ', 'g')) = UPPER(REGEXP_REPLACE(TRIM(t.student_name), '\s+', ' ', 'g'))
    );

    RAISE NOTICE 'Kelas 3A (ID: %): % dari 30 siswa cocok, % baris NISN diperbarui.',
        v_class_id, v_matched_count, v_updated_count;

    IF v_missing_names IS NOT NULL THEN
        RAISE WARNING 'Nama siswa berikut tidak ditemukan persis di Kelas 3A: %', v_missing_names;
    END IF;
END $$;
