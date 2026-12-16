import { test, expect, type Page } from '@playwright/test';

const MOCK_USER_ID = 'a3b17c91-2394-4d87-9759-3fb7072dbcb0';
const MOCK_CLASS_ID = 'c0926bdf-fb35-46bd-8588-e25fa6312a02';
const MOCK_STUDENT_1 = 'st-001';
const MOCK_STUDENT_2 = 'st-002';

const MOCK_AUTH_SESSION = {
  access_token: 'mock-access-token',
  token_type: 'bearer',
  expires_in: 3600,
  refresh_token: 'mock-refresh-token',
  user: {
    id: MOCK_USER_ID,
    aud: 'authenticated',
    role: 'authenticated',
    email: 'walas3a@mialirsyad.sch.id',
    email_confirmed_at: '2026-06-17T22:00:00Z',
    phone: '',
    confirmed_at: '2026-06-17T22:00:00Z',
    last_sign_in_at: '2026-06-17T22:00:00Z',
    app_metadata: { provider: 'email', providers: ['email'] },
    user_metadata: { name: 'Pak Bagas', school_name: 'MI Al Irsyad Kota Madiun' },
    identities: [],
    created_at: '2026-06-17T22:00:00Z',
    updated_at: '2026-06-17T22:00:00Z',
  },
  expires_at: 9999999999,
};

async function authenticateWalas(page: Page) {
  await page.route('**/release-notes.json*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
  );
  await page.addInitScript((session) => {
    window.localStorage.setItem('portal-guru-auth', JSON.stringify(session));
    window.localStorage.setItem('onboarding_completed', 'true');
  }, MOCK_AUTH_SESSION);

  await page.route('**/auth/v1/user**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(MOCK_AUTH_SESSION.user),
    });
  });

  await page.route('**/rest/v1/**', async (route) => {
    const url = route.request().url();
    if (url.includes('/user_roles')) {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ role: 'teacher' }]) });
    } else if (url.includes('/teacher_class_assignments')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          { id: 'tca-1', teacher_user_id: MOCK_USER_ID, class_id: MOCK_CLASS_ID, assignment_role: 'homeroom', deleted_at: null },
        ]),
      });
    } else if (url.includes('/classes')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([{ id: MOCK_CLASS_ID, name: 'Kelas 3A', user_id: MOCK_USER_ID, deleted_at: null }]),
      });
    } else if (url.includes('/semesters')) {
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
    } else if (url.includes('/academic_years')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([{ id: 'ay-1', name: '2026/2027', is_active: true }]),
      });
    } else if (url.includes('/students')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          { id: MOCK_STUDENT_1, name: 'AISYAH PUTRI', gender: 'P', nisn: '0123456789', class_id: MOCK_CLASS_ID, deleted_at: null },
          { id: MOCK_STUDENT_2, name: 'MUHAMMAD FAIZ', gender: 'L', nisn: '0987654321', class_id: MOCK_CLASS_ID, deleted_at: null },
        ]),
      });
    } else if (url.includes('/bintang_monthly_evaluations') || url.includes('/bintang_evaluations')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          {
            id: 'ev-1',
            student_id: MOCK_STUDENT_1,
            month: '2026-12',
            adab_score: 'A',
            kedisiplinan_score: 'A',
            kerapian_score: 'A',
            is_published: true,
            evaluator_id: MOCK_USER_ID,
          },
          {
            id: 'ev-2',
            student_id: MOCK_STUDENT_2,
            month: '2026-12',
            adab_score: 'C',
            kedisiplinan_score: 'B',
            kerapian_score: 'A',
            is_published: false,
            evaluator_id: MOCK_USER_ID,
          },
        ]),
      });
    } else if (url.includes('/violations')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          {
            id: 'v-1',
            student_id: MOCK_STUDENT_2,
            date: '2026-11-18',
            description: 'Tidak memakai ikat pinggang',
            severity: 'ringan',
            points: 5,
            context_notes: 'Sudah diingatkan',
            follow_up_notes: null,
            deleted_at: null,
          },
        ]),
      });
    } else if (url.includes('/attendance')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          { student_id: MOCK_STUDENT_1, status: 'Hadir', date: '2026-11-10', deleted_at: null },
          { student_id: MOCK_STUDENT_2, status: 'Hadir', date: '2026-11-10', deleted_at: null },
        ]),
      });
    } else {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) });
    }
  });
}

test.describe('BINTANG Pegangan Rapotan E2E', () => {
  test('homeroom teacher opens Pegangan Rapotan modal, filters students, toggles points, and marks pickup', async ({ page }) => {
    await authenticateWalas(page);
    await page.goto('/bintang');

    // Select Kelas 3A from the header dropdown
    await page.getByRole('button', { name: /Pilih Kelas/i }).click();
    await page.getByRole('option', { name: 'Kelas 3A' }).click();

    const guideButton = page.getByRole('button', { name: /Pegangan Rapotan/i });
    await expect(guideButton).toBeVisible();
    await guideButton.click();

    // Scope all assertions and clicks inside the open Pegangan Rapotan dialog
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText(/Pegangan Rapotan Wali Kelas — Kelas 3A/i)).toBeVisible();
    await expect(dialog.getByText('Aisyah Putri').first()).toBeVisible();
    await expect(dialog.getByText('Muhammad Faiz').first()).toBeVisible();

    // Select Muhammad Faiz inside the modal list to inspect violation details and toggle points display
    await dialog.getByRole('button', { name: /Muhammad Faiz/i }).first().click();
    await expect(dialog.getByText(/Tidak memakai ikat pinggang/).first()).toBeVisible();

    const togglePointsBtn = dialog.getByRole('button', { name: /Poin: Sembunyi/i });
    await expect(togglePointsBtn).toBeVisible();
    await togglePointsBtn.click();
    await expect(dialog.getByRole('button', { name: /Poin: Tampil/i })).toBeVisible();

    // Mark report as picked up
    await dialog.getByRole('button', { name: /Tandai Diambil/i }).click();
    await expect(dialog.getByRole('button', { name: /Sudah Diambil/i })).toBeVisible();
  });
});
