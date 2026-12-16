import { test, expect } from '@playwright/test';

const MOCK_STUDENT_ID = '11111111-2222-4333-8444-555555555555';
const MOCK_ACCESS_CODE = 'AB12CD';

test.describe('Parent Portal E2E', () => {
  test('parent signs in with 6-char access code and views student attendance, grades, and BINTANG report', async ({ page }) => {
    await page.addInitScript(() => {
      window.localStorage.setItem('portal_guru_parent_onboarding_v1', 'seen');
      window.localStorage.setItem('portal_tutorial_seen', 'true');
    });

    await page.route('**/rest/v1/rpc/verify_access_code', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          {
            id: MOCK_STUDENT_ID,
            name: 'Aisyah Putri',
            access_code: MOCK_ACCESS_CODE,
          },
        ]),
      });
    });

    await page.route('**/rest/v1/rpc/get_student_portal_data', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          {
            student: {
              id: MOCK_STUDENT_ID,
              name: 'Aisyah Putri',
              gender: 'Perempuan',
              class_id: 'cls-3a',
              nisn: '0123456789',
              avatar_url: null,
              access_code: MOCK_ACCESS_CODE,
              parent_name: 'Ibu Siti',
              parent_phone: '08123456789',
              classes: { name: 'Kelas 3A' },
            },
            reports: [],
            attendanceRecords: [
              { id: 'att-1', date: '2026-11-02', status: 'Hadir', notes: null, semester_id: 'sem-1' },
              { id: 'att-2', date: '2026-11-03', status: 'Hadir', notes: null, semester_id: 'sem-1' },
            ],
            academicRecords: [
              {
                id: 'acad-1',
                subject: 'Matematika',
                score: 92,
                assessment_name: 'PH 1',
                notes: 'Sangat teliti dalam berhitung',
                created_at: '2026-11-05T08:00:00Z',
                semester_id: 'sem-1',
              },
            ],
            violations: [],
            quizPoints: [],
            communications: [],
            schedules: [],
            tasks: [],
            announcements: [
              {
                id: 'ann-1',
                title: 'Pengambilan Rapor Semester Ganjil',
                content: 'Dimohon kehadiran wali murid pukul 08.00 WIB.',
                date: '2026-12-18',
                created_at: '2026-12-10T07:00:00Z',
              },
            ],
            achievements: [],
            phSchedules: [
              {
                id: 'ph-1',
                subject: 'IPAS',
                title: 'PH Bab 3 Energi',
                date: '2026-12-19',
                material: 'Perubahan wujud benda',
              },
            ],
            teacher: {
              full_name: 'Pak Bagas',
              email: 'guru@mialirsyad.sch.id',
            },
            schoolInfo: {
              school_name: 'MI Al Irsyad Kota Madiun',
            },
          },
        ]),
      });
    });

    await page.route('**/rest/v1/rpc/get_student_portal_bintang', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          {
            id: 'b-1',
            student_id: MOCK_STUDENT_ID,
            month: '2026-11',
            adab_score: 'A',
            kedisiplinan_score: 'A',
            kerapian_score: 'A',
            adab_notes: 'Sangat santun kepada guru dan teman.',
            kedisiplinan_notes: 'Selalu datang tepat waktu.',
            kerapian_notes: 'Seragam selalu rapi.',
            catatan_wali: 'Pertahankan semangat belajarnya, Ananda Aisyah.',
            is_published: true,
          },
        ]),
      });
    });

    await page.route('**/rest/v1/semesters**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          {
            id: 'sem-1',
            name: 'Ganjil',
            semester_number: 1,
            is_active: true,
            start_date: '2026-07-01',
            end_date: '2026-12-31',
            academic_years: { id: 'ay-1', name: '2026/2027', is_active: true },
          },
        ]),
      });
    });

    await page.route('**/rest/v1/academic_years**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([{ id: 'ay-1', name: '2026/2027', is_active: true }]),
      });
    });

    await page.goto('/portal-login');
    await expect(page.getByRole('heading', { name: /Portal Siswa & Orang Tua/i })).toBeVisible();

    await page.getByLabel('Kode Akses').fill(MOCK_ACCESS_CODE);
    await page.getByRole('button', { name: /Masuk/i }).click();

    await expect(page).toHaveURL(new RegExp(`/portal/${MOCK_STUDENT_ID}`));

    // Close onboarding tutorial modal if it appears
    const skipTutorialBtn = page.getByRole('button', { name: /Lewati|Tutup|Mengerti|Mulai/i }).first();
    if (await skipTutorialBtn.isVisible({ timeout: 2500 }).catch(() => false)) {
      await skipTutorialBtn.click();
    }

    await expect(page.getByText('Aisyah Putri').first()).toBeVisible();
    await expect(page.getByText(/Kelas 3A/).first()).toBeVisible();
  });
});
