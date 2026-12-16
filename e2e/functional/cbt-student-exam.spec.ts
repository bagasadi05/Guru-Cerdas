import { test, expect } from '@playwright/test';

const SAMPLE_SVG_DATA_URI =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180"><rect width="320" height="180" fill="#ecfdf5"/><circle cx="160" cy="90" r="55" fill="#10b981"/></svg>'
  );

const OPTION_SVG_DATA_URI =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="100" viewBox="0 0 160 100"><rect width="160" height="100" fill="#eff6ff"/><polygon points="80,15 135,85 25,85" fill="#2563eb"/></svg>'
  );

test.describe('CBT Student Exam E2E', () => {
  test('student logs in with prefilled token, answers image questions, and submits exam', async ({ page }) => {
    const savedBatches: unknown[] = [];

    await page.route('**/rest/v1/rpc/cbt_student_start_exam', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          session_token: 'sess-e2e-token-1',
          participant_id: 'part-e2e-1',
          student: { id: 'stu-1', name: 'Aisyah Putri', nis: '0123456789' },
          exam: {
            id: 'exam-e2e-1',
            title: 'Latihan CBT PG Bergambar',
            subject: 'Matematika & IPAS',
            duration_minutes: 30,
            max_cheat_violations: 5,
            min_submit_minutes: 0,
            randomize_options: false,
          },
          remaining_seconds: 1800,
          cheat_count: 0,
          questions: [
            {
              question_id: 'q-img-1',
              order_number: 1,
              question_type: 'PG',
              question_text: 'Perhatikan gambar lingkaran di atas. Bangun datar tersebut adalah...',
              question_image_url: SAMPLE_SVG_DATA_URI,
              weight: 10,
              options: [
                { option_label: 'A', option_text: 'Lingkaran', option_image_url: '', pair_text: '' },
                { option_label: 'B', option_text: 'Persegi', option_image_url: '', pair_text: '' },
                { option_label: 'C', option_text: 'Segitiga', option_image_url: '', pair_text: '' },
              ],
            },
            {
              question_id: 'q-img-2',
              order_number: 2,
              question_type: 'PG',
              question_text: 'Pilih gambar yang menunjukkan bangun segitiga:',
              question_image_url: '',
              weight: 10,
              options: [
                { option_label: 'A', option_text: 'Gambar 1', option_image_url: SAMPLE_SVG_DATA_URI, pair_text: '' },
                { option_label: 'B', option_text: 'Gambar 2', option_image_url: OPTION_SVG_DATA_URI, pair_text: '' },
              ],
            },
          ],
          saved_answers: {},
        }),
      });
    });

    await page.route('**/rest/v1/rpc/cbt_student_save_answers_batch', async (route) => {
      savedBatches.push(route.request().postDataJSON());
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          saved_count: 1,
          remaining_seconds: 1790,
        }),
      });
    });

    await page.route('**/rest/v1/rpc/cbt_student_submit_exam', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          show_score: true,
          show_discussion: false,
          result: {
            exam_title: 'Latihan CBT PG Bergambar',
            final_grade: 100,
            correct_count: 2,
            wrong_count: 0,
            unanswered_count: 0,
            is_passed: true,
          },
        }),
      });
    });

    await page.goto('/cbt/ujian?token=GMB3A8');

    // Verify login screen and prefilled exam token
    await expect(page.getByRole('heading', { name: 'Portal Ujian CBT' })).toBeVisible();
    await expect(page.locator('#cbt-token')).toHaveValue('GMB3A8');

    // Fill student identity & access code
    await page.locator('#cbt-nis').fill('Aisyah Putri');
    await page.locator('#cbt-access-code').fill('AB12CD');
    await page.getByRole('button', { name: 'Mulai Ujian' }).click();

    // Active exam runner loads Question 1 with question image
    await expect(page.getByText('Latihan CBT PG Bergambar')).toBeVisible();
    await expect(page.getByText(/Perhatikan gambar lingkaran/)).toBeVisible();
    const q1Image = page.locator('img[alt="Lampiran soal"]').first();
    await expect(q1Image).toBeVisible();
    const q1NaturalWidth = await q1Image.evaluate((img: HTMLImageElement) => img.naturalWidth);
    expect(q1NaturalWidth).toBeGreaterThan(0);

    // Select option A
    await page.getByRole('button', { name: /Lingkaran/ }).click();
    await expect(page.getByText(/Terjawab 1\/2/)).toBeVisible();

    // Move to Question 2 and verify image options render
    await page.getByRole('button', { name: /Berikutnya|Selanjutnya/i }).click();
    await expect(page.getByText(/Pilih gambar yang menunjukkan bangun segitiga/)).toBeVisible();
    const optImage = page.locator('img[alt="Lampiran opsi B"]').first();
    await expect(optImage).toBeVisible();
    const optNaturalWidth = await optImage.evaluate((img: HTMLImageElement) => img.naturalWidth);
    expect(optNaturalWidth).toBeGreaterThan(0);
    await page.getByRole('button', { name: /Gambar 2/ }).click();
    await expect(page.getByText(/Terjawab 2\/2/)).toBeVisible();

    // Open submit confirmation modal and confirm submission
    await page.getByRole('button', { name: /Selesai & Kumpulkan|Kumpulkan Ujian/i }).first().click();
    await expect(page.getByText('Konfirmasi Pengumpulan Ujian')).toBeVisible();
    await page.getByRole('button', { name: 'Ya, Kumpulkan Sekarang' }).click();

    // Verify final result screen
    await expect(page.getByRole('heading', { name: 'Ujian Selesai Dikumpulkan' })).toBeVisible();
    await expect(page.getByText('Nilai Akhir')).toBeVisible();
    await expect(page.getByText('100')).toBeVisible();
  });
});
