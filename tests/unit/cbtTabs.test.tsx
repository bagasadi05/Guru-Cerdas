import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { CbtMonitoringTab } from '../../src/components/pages/cbt/components/CbtMonitoringTab';
import { CbtResultsTab } from '../../src/components/pages/cbt/components/CbtResultsTab';
import type { CbtExam } from '../../src/types/cbt';
import type {
  CbtEssayAnswerRow,
  CbtItemAnalysisRow,
  CbtMonitoringRow,
  CbtResultRow,
} from '../../src/services/cbtService';

const SAMPLE_EXAM: CbtExam = {
  id: 'exam-1',
  user_id: 'teacher-1',
  bank_id: 'bank-1',
  title: 'PH 1 Matematika',
  subject: 'Matematika',
  semester_id: 'sem-1',
  target_class_ids: ['cls-1'],
  exam_date: '2026-10-15',
  start_time: '08:00',
  end_time: '09:00',
  timezone: 'Asia/Jakarta',
  duration_minutes: 60,
  question_count: 10,
  selection_method: 'RANDOM',
  randomize_questions: true,
  randomize_options: true,
  max_attempts: 1,
  max_cheat_violations: 3,
  min_submit_minutes: 5,
  token: 'ABC123',
  show_score: true,
  show_discussion: false,
  kkm: 75,
  status: 'Aktif',
  deleted_at: null,
  created_at: '2026-10-10T00:00:00Z',
  updated_at: '2026-10-10T00:00:00Z',
};

const MONITORING_ROWS: CbtMonitoringRow[] = [
  {
    id: 'part-1',
    exam_id: 'exam-1',
    student_id: 'stu-1',
    student_name: 'Ahmad Fauzi',
    student_nis: '1001',
    class_name: '3A',
    status: 'IN_PROGRESS',
    started_at: '2026-10-15T01:00:00Z',
    server_deadline: '2026-10-15T02:00:00Z',
    submitted_at: null,
    cheat_count: 2,
    cheat_details: [
      { violation_type: 'TAB_SWITCH', created_at: '2026-10-15T01:10:00Z' },
    ],
    has_active_session: true,
  },
  {
    id: 'part-2',
    exam_id: 'exam-1',
    student_id: 'stu-2',
    student_name: 'Siti Aisyah',
    student_nis: '-',
    class_name: '3A',
    status: 'SUBMITTED',
    started_at: '2026-10-15T01:00:00Z',
    server_deadline: '2026-10-15T02:00:00Z',
    submitted_at: '2026-10-15T01:45:00Z',
    cheat_count: 0,
    cheat_details: [],
    has_active_session: false,
  },
];

const RESULT_ROWS: CbtResultRow[] = [
  {
    id: 'res-1',
    participant_id: 'part-2',
    exam_id: 'exam-1',
    student_id: 'stu-2',
    class_id: 'cls-1',
    student_name: 'Siti Aisyah',
    student_nis: '1002',
    class_name: '3A',
    total_score_obtained: 85,
    total_max_score: 100,
    final_grade: 85,
    correct_count: 8,
    wrong_count: 2,
    unanswered_count: 0,
    is_passed: true,
    synced_to_academic_records: false,
    submitted_at: '2026-10-15T01:45:00Z',
  },
];

const ESSAY_ROWS: CbtEssayAnswerRow[] = [
  {
    id: 'ans-1',
    participant_id: 'part-2',
    student_name: 'Siti Aisyah',
    student_nis: '1002',
    question_id: 'q-1',
    question_text: 'Jelaskan sifat komutatif penjumlahan!',
    student_answer: 'a + b = b + a',
    score_obtained: 8,
    max_score: 10,
  },
];

const ANALYSIS_ROWS: CbtItemAnalysisRow[] = [
  {
    order_number: 1,
    question_id: 'q-1',
    question_type: 'PG',
    question_text: '2 + 3 = ...',
    total_participants: 20,
    correct_count: 16,
    difficulty_p: 0.8,
    difficulty_label: 'Mudah',
    discrimination_d: 0.45,
    discrimination_label: 'Sangat Baik',
  },
];

describe('CbtMonitoringTab', () => {
  it('renders participant progress bar, flagged badge, cheat log expansion, and action callbacks', () => {
    const onToggleExpandCheat = vi.fn();
    const onForceSubmit = vi.fn();
    const onExtendDeadline = vi.fn();
    const onOpenReopenDialog = vi.fn();
    const onResetStudentSession = vi.fn();
    const onRotateToken = vi.fn();

    render(
      <CbtMonitoringTab
        exams={[SAMPLE_EXAM]}
        selectedExamId="exam-1"
        selectedExam={SAMPLE_EXAM}
        onSelectExamId={vi.fn()}
        monitoringRows={MONITORING_ROWS}
        monitoringProgress={{
          total: 2,
          submitted: 1,
          inProgress: 1,
          flagged: 1,
          submittedPct: 50,
        }}
        expandedCheatId="part-1"
        onToggleExpandCheat={onToggleExpandCheat}
        autoRefreshMon
        onToggleAutoRefresh={vi.fn()}
        loading={false}
        rotatingTokenExamId={null}
        onRefresh={vi.fn()}
        onRotateToken={onRotateToken}
        onFinalizeExpired={vi.fn()}
        onForceSubmit={onForceSubmit}
        onExtendDeadline={onExtendDeadline}
        onOpenReopenDialog={onOpenReopenDialog}
        onResetStudentSession={onResetStudentSession}
        inputClass="input"
        cardClass="card"
      />,
    );

    expect(screen.getByLabelText('Progres pengumpulan peserta CBT')).toBeInTheDocument();
    expect(screen.getByText('Selesai 1/2 (50%)')).toBeInTheDocument();
    expect(screen.getByText('Mengerjakan 1')).toBeInTheDocument();
    expect(screen.getByText('1 terindikasi curang')).toBeInTheDocument();
    expect(screen.getAllByText('TAB_SWITCH').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: 'Rotasi Token' }));
    expect(onRotateToken).toHaveBeenCalledWith(SAMPLE_EXAM);

    fireEvent.click(screen.getAllByRole('button', { name: /Paksa Kumpulkan/i })[0]);
    expect(onForceSubmit).toHaveBeenCalledWith(MONITORING_ROWS[0]);

    fireEvent.click(screen.getAllByRole('button', { name: '+15m' })[0]);
    expect(onExtendDeadline).toHaveBeenCalledWith(MONITORING_ROWS[0], 15);

    fireEvent.click(screen.getAllByRole('button', { name: /Buka Ulang/i })[0]);
    expect(onOpenReopenDialog).toHaveBeenCalledWith(MONITORING_ROWS[1]);

    fireEvent.click(screen.getAllByRole('button', { name: /Reset Login/i })[0]);
    expect(onResetStudentSession).toHaveBeenCalledWith(MONITORING_ROWS[0]);
  });
});

describe('CbtResultsTab', () => {
  it('disables sync when semester is locked and shows lock banner', () => {
    const lockedSemester = { id: 'sem-1', name: 'Ganjil', is_locked: true };

    render(
      <CbtResultsTab
        exams={[SAMPLE_EXAM]}
        selectedExamId="exam-1"
        onSelectExamId={vi.fn()}
        semesters={[lockedSemester]}
        activeSemester={lockedSemester}
        selectedSyncSemester={lockedSemester}
        effectiveSyncSemesterId="sem-1"
        onChangeSyncSemesterId={vi.fn()}
        formatSemesterOptionLabel={(s) => s.name || s.id}
        semesterLoading={false}
        isSyncSemesterLocked
        loading={false}
        resultRows={RESULT_ROWS}
        essayRows={[]}
        essayDraftScores={{}}
        essaySavingIds={{}}
        essayErrorMap={{}}
        hasSavingEssays={false}
        savingEssayCount={0}
        hasInvalidEssays={false}
        onEssayScoreChange={vi.fn()}
        onCommitEssayScore={vi.fn()}
        onExportExcel={vi.fn()}
        onSyncToAcademicRecords={vi.fn()}
        analysisRows={[]}
        analysisLoading={false}
        onLoadItemAnalysis={vi.fn()}
        inputClass="input"
        cardClass="card"
      />,
    );

    expect(screen.getByText(/Semester tujuan terkunci/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sinkronkan ke Nilai Akademik' })).toBeDisabled();
  });

  it('supports essay score editing, item analysis rendering, and sync/export actions', () => {
    const onEssayScoreChange = vi.fn();
    const onCommitEssayScore = vi.fn();
    const onExportExcel = vi.fn();
    const onSyncToAcademicRecords = vi.fn();
    const onLoadItemAnalysis = vi.fn();
    const openSemester = { id: 'sem-1', name: 'Ganjil 2026/2027', is_locked: false };

    render(
      <CbtResultsTab
        exams={[SAMPLE_EXAM]}
        selectedExamId="exam-1"
        onSelectExamId={vi.fn()}
        semesters={[openSemester]}
        activeSemester={openSemester}
        selectedSyncSemester={openSemester}
        effectiveSyncSemesterId="sem-1"
        onChangeSyncSemesterId={vi.fn()}
        formatSemesterOptionLabel={(s) => s.name || s.id}
        semesterLoading={false}
        isSyncSemesterLocked={false}
        loading={false}
        resultRows={RESULT_ROWS}
        essayRows={ESSAY_ROWS}
        essayDraftScores={{ 'ans-1': '9' }}
        essaySavingIds={{}}
        essayErrorMap={{}}
        hasSavingEssays={false}
        savingEssayCount={0}
        hasInvalidEssays={false}
        onEssayScoreChange={onEssayScoreChange}
        onCommitEssayScore={onCommitEssayScore}
        onExportExcel={onExportExcel}
        onSyncToAcademicRecords={onSyncToAcademicRecords}
        analysisRows={ANALYSIS_ROWS}
        analysisLoading={false}
        onLoadItemAnalysis={onLoadItemAnalysis}
        inputClass="input"
        cardClass="card"
      />,
    );

    const essayInput = screen.getByLabelText('Skor:');
    fireEvent.change(essayInput, { target: { value: '9.5' } });
    expect(onEssayScoreChange).toHaveBeenCalledWith(ESSAY_ROWS[0], '9.5');

    fireEvent.click(screen.getByRole('button', { name: 'Simpan' }));
    expect(onCommitEssayScore).toHaveBeenCalledWith(ESSAY_ROWS[0]);

    fireEvent.click(screen.getByRole('button', { name: 'Ekspor Excel (.xlsx)' }));
    expect(onExportExcel).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Sinkronkan ke Nilai Akademik' }));
    expect(onSyncToAcademicRecords).toHaveBeenCalledTimes(1);

    expect(screen.getByText('16/20')).toBeInTheDocument();
    expect(screen.getByText('0.8 (Mudah)')).toBeInTheDocument();
    expect(screen.getByText('0.45 (Sangat Baik)')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Hitung Analisis Butir' }));
    expect(onLoadItemAnalysis).toHaveBeenCalledTimes(1);
  });
});
