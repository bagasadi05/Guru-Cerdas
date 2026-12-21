import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import React from 'react';
import { BrankasHeader } from '../../src/components/pages/brankas/components/BrankasHeader';
import { BrankasClassCard } from '../../src/components/pages/brankas/components/BrankasClassCard';
import { BrankasClassGrid } from '../../src/components/pages/brankas/components/BrankasClassGrid';
import { BrankasModals } from '../../src/components/pages/brankas/components/BrankasModals';
import { BrankasStudentDetailViewer } from '../../src/components/pages/brankas/components/BrankasStudentDetailViewer';
import { ClassItem, Student, StudentHistoryData, StudentStats } from '../../src/components/pages/brankas/types';

describe('Brankas Components Decomposition', () => {
  const mockClass: ClassItem = {
    id: 'cls-1',
    name: '7A',
    academic_year: '2025/2026',
    grade_level: 7,
    is_archived: false,
    user_id: 'usr-1',
    created_at: new Date().toISOString(),
  };

  const mockStudent: Student = {
    id: 'stu-1',
    name: 'Budi Santoso',
    class_id: 'cls-1',
    gender: 'Laki-laki',
  };

  const mockHistory: StudentHistoryData = {
    academics: [
      { id: 'ac-1', subject: 'Matematika', score: 88, assessment_name: 'UTS' },
    ],
    attendance: [],
    violations: [
      { id: 'vio-1', date: '2025-10-10', description: 'Terlambat', points: 5 },
    ],
    quizPoints: [
      { id: 'qp-1', quiz_name: 'Diskusi Kelompok', category: 'Keaktifan', points: 10 },
    ],
  };

  const mockStatsNullAttendance: StudentStats = {
    avgScore: 88,
    attendanceRate: null as unknown as number,
    totalViolations: 5,
    totalQuizPoints: 10,
    present: 0,
    totalAttendance: 0,
    sakit: 0,
    izin: 0,
    alpha: 0,
  };

  it('renders BrankasHeader with correct counts', () => {
    render(
      <BrankasHeader
        activeCount={5}
        archivedCount={2}
        totalArchivedStudents={45}
      />
    );

    expect(screen.getByText('Brankas Kelas')).toBeInTheDocument();
    expect(screen.getByText(/5 kelas aktif/i)).toBeInTheDocument();
    expect(screen.getByText(/2 di brankas/i)).toBeInTheDocument();
    expect(screen.getByText(/45 siswa diarsipkan/i)).toBeInTheDocument();
  });

  it('renders BrankasClassCard in active mode with archive button', () => {
    const onArchive = vi.fn();
    render(
      <BrankasClassCard
        cls={mockClass}
        studentCount={30}
        academicYearLabel="2025/2026"
        onOpenDetail={() => {}}
        onConfirmRestore={() => {}}
        onConfirmArchive={onArchive}
      />
    );

    expect(screen.getByText('Kelas 7A')).toBeInTheDocument();
    expect(screen.getByText('Tingkat 7')).toBeInTheDocument();
    expect(screen.getByText('30 siswa')).toBeInTheDocument();
    expect(screen.getByText('Aktif')).toBeInTheDocument();

    const archiveBtn = screen.getByRole('button', { name: /simpan di brankas/i });
    fireEvent.click(archiveBtn);
    expect(onArchive).toHaveBeenCalledWith(mockClass);
  });

  it('renders BrankasClassCard in archived mode with detail and restore buttons', () => {
    const onDetail = vi.fn();
    const onRestore = vi.fn();
    const archivedClass = { ...mockClass, is_archived: true };

    render(
      <BrankasClassCard
        cls={archivedClass}
        studentCount={28}
        academicYearLabel="2024/2025"
        onOpenDetail={onDetail}
        onConfirmRestore={onRestore}
        onConfirmArchive={() => {}}
      />
    );

    expect(screen.getByText('Terarsip')).toBeInTheDocument();
    const detailBtn = screen.getByRole('button', { name: /buka arsip/i });
    fireEvent.click(detailBtn);
    expect(onDetail).toHaveBeenCalledWith(archivedClass);

    const restoreBtn = screen.getByRole('button', { name: /pulihkan kelas ke dashboard/i });
    fireEvent.click(restoreBtn);
    expect(onRestore).toHaveBeenCalledWith(archivedClass);
  });

  it('handles ARIA tablist, keyboard navigation, and search clear in BrankasClassGrid', () => {
    const onTabSwitch = vi.fn();
    const onSearchChange = vi.fn();

    render(
      <MemoryRouter>
        <BrankasClassGrid
          activeTab="active"
          onTabSwitch={onTabSwitch}
          activeCount={3}
          archivedCount={1}
          searchQuery="7A"
          onSearchChange={onSearchChange}
          displayedClasses={[mockClass]}
          studentCountMap={{ 'cls-1': 30 }}
          getAcademicYearLabel={() => '2025/2026'}
          onOpenDetail={() => {}}
          onConfirmRestore={() => {}}
          onConfirmArchive={() => {}}
        />
      </MemoryRouter>
    );

    const tablist = screen.getByRole('tablist', { name: /filter status kelas/i });
    expect(tablist).toBeInTheDocument();

    const activeTab = screen.getByRole('tab', { name: /kelas aktif/i });
    const archivedTab = screen.getByRole('tab', { name: /brankas arsip/i });

    expect(activeTab).toHaveAttribute('aria-selected', 'true');
    expect(activeTab).toHaveAttribute('tabindex', '0');
    expect(archivedTab).toHaveAttribute('aria-selected', 'false');
    expect(archivedTab).toHaveAttribute('tabindex', '-1');

    const tabpanel = screen.getByRole('tabpanel');
    expect(tabpanel).toHaveAttribute('aria-labelledby', activeTab.id);

    // Keyboard navigation
    fireEvent.keyDown(activeTab, { key: 'ArrowRight' });
    expect(onTabSwitch).toHaveBeenCalledWith('archived');

    fireEvent.keyDown(archivedTab, { key: 'Home' });
    expect(onTabSwitch).toHaveBeenCalledWith('active');

    fireEvent.keyDown(activeTab, { key: 'End' });
    expect(onTabSwitch).toHaveBeenCalledWith('archived');

    // Search input & clear button
    const searchInput = screen.getByLabelText(/cari kelas di brankas/i);
    fireEvent.change(searchInput, { target: { value: '7B' } });
    expect(onSearchChange).toHaveBeenCalledWith('7B');

    const clearBtn = screen.getByRole('button', { name: /hapus pencarian kelas/i });
    fireEvent.click(clearBtn);
    expect(onSearchChange).toHaveBeenCalledWith('');

    // Tab click
    fireEvent.click(archivedTab);
    expect(onTabSwitch).toHaveBeenCalledWith('archived');
  });

  it('links archive confirm label, trims confirmText, and guards pending modal close in BrankasModals', () => {
    const onArchive = vi.fn();
    const onCloseArchive = vi.fn();
    const onCloseRestore = vi.fn();
    const onConfirmTextChange = vi.fn();

    const { rerender } = render(
      <BrankasModals
        confirmArchiveClass={mockClass}
        onCloseArchiveModal={onCloseArchive}
        confirmText=""
        onConfirmTextChange={onConfirmTextChange}
        onArchive={onArchive}
        isArchivePending={false}
        confirmRestoreClass={null}
        onCloseRestoreModal={onCloseRestore}
        onRestore={() => {}}
        isRestorePending={false}
      />
    );

    expect(screen.getByText('Simpan Kelas di Brankas?')).toBeInTheDocument();

    const confirmInput = screen.getByLabelText(/ketik "arsip" untuk mengonfirmasi/i);
    expect(confirmInput).toHaveAttribute('id', 'archive-confirm-input');
    expect(confirmInput).toHaveAttribute('autocomplete', 'off');
    expect(confirmInput).toHaveAttribute('spellcheck', 'false');

    const confirmBtn = screen.getByRole('button', { name: /ya, masukkan brankas/i });
    expect(confirmBtn).toBeDisabled();

    // Rerender with padded "  ARSIP  " filled
    rerender(
      <BrankasModals
        confirmArchiveClass={mockClass}
        onCloseArchiveModal={onCloseArchive}
        confirmText="  ARSIP  "
        onConfirmTextChange={onConfirmTextChange}
        onArchive={onArchive}
        isArchivePending={false}
        confirmRestoreClass={null}
        onCloseRestoreModal={onCloseRestore}
        onRestore={() => {}}
        isRestorePending={false}
      />
    );

    expect(confirmBtn).not.toBeDisabled();
    fireEvent.click(confirmBtn);
    expect(onArchive).toHaveBeenCalled();

    // Rerender pending state: Batal disabled and close guarded
    rerender(
      <BrankasModals
        confirmArchiveClass={mockClass}
        onCloseArchiveModal={onCloseArchive}
        confirmText="ARSIP"
        onConfirmTextChange={onConfirmTextChange}
        onArchive={onArchive}
        isArchivePending={true}
        confirmRestoreClass={null}
        onCloseRestoreModal={onCloseRestore}
        onRestore={() => {}}
        isRestorePending={false}
      />
    );

    const cancelBtn = screen.getByRole('button', { name: /batal/i });
    expect(cancelBtn).toBeDisabled();
    fireEvent.click(cancelBtn);
    expect(onCloseArchive).not.toHaveBeenCalled();

    // Restore modal pending guard
    rerender(
      <BrankasModals
        confirmArchiveClass={null}
        onCloseArchiveModal={onCloseArchive}
        confirmText=""
        onConfirmTextChange={onConfirmTextChange}
        onArchive={onArchive}
        isArchivePending={false}
        confirmRestoreClass={{ ...mockClass, is_archived: true }}
        onCloseRestoreModal={onCloseRestore}
        onRestore={() => {}}
        isRestorePending={true}
      />
    );

    const restoreCancelBtn = screen.getByRole('button', { name: /batal/i });
    expect(restoreCancelBtn).toBeDisabled();
    fireEvent.click(restoreCancelBtn);
    expect(onCloseRestore).not.toHaveBeenCalled();
  });

  it('renders error/retry UI for students and history in BrankasStudentDetailViewer', () => {
    const onRetryStudents = vi.fn();
    const onRetryHistory = vi.fn();

    const { rerender } = render(
      <BrankasStudentDetailViewer
        detailClass={{ ...mockClass, is_archived: true }}
        academicYearLabel="2024/2025"
        onBack={() => {}}
        studentSearchQuery=""
        onStudentSearchChange={() => {}}
        classStudents={[]}
        displayedStudents={[]}
        loadingStudents={false}
        studentsError={new Error('Network error')}
        onRetryStudents={onRetryStudents}
        selectedStudent={null}
        onSelectStudent={() => {}}
        studentHistory={null}
        loadingStudentHistory={false}
        studentStats={null}
      />
    );

    expect(screen.getByText(/gagal memuat daftar siswa/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /coba lagi/i }));
    expect(onRetryStudents).toHaveBeenCalledTimes(1);

    rerender(
      <BrankasStudentDetailViewer
        detailClass={{ ...mockClass, is_archived: true }}
        academicYearLabel="2024/2025"
        onBack={() => {}}
        studentSearchQuery=""
        onStudentSearchChange={() => {}}
        classStudents={[mockStudent]}
        displayedStudents={[mockStudent]}
        loadingStudents={false}
        selectedStudent={mockStudent}
        onSelectStudent={() => {}}
        studentHistory={null}
        loadingStudentHistory={false}
        historyError={new Error('History error')}
        onRetryHistory={onRetryHistory}
        studentStats={null}
      />
    );

    expect(screen.getByText(/gagal memuat riwayat belajar siswa/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /coba lagi/i }));
    expect(onRetryHistory).toHaveBeenCalledTimes(1);
  });

  it('renders null attendanceRate as "-", detail lists, aria-pressed, and SR hint in BrankasStudentDetailViewer', () => {
    const onStudentSearchChange = vi.fn();

    render(
      <BrankasStudentDetailViewer
        detailClass={{ ...mockClass, is_archived: true }}
        academicYearLabel="2024/2025"
        onBack={() => {}}
        studentSearchQuery="Budi"
        onStudentSearchChange={onStudentSearchChange}
        classStudents={[mockStudent]}
        displayedStudents={[mockStudent]}
        loadingStudents={false}
        selectedStudent={mockStudent}
        onSelectStudent={() => {}}
        studentHistory={mockHistory}
        loadingStudentHistory={false}
        studentStats={mockStatsNullAttendance}
      />
    );

    // Search input label & clear button
    expect(screen.getByLabelText(/cari siswa di arsip kelas/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /hapus pencarian siswa/i }));
    expect(onStudentSearchChange).toHaveBeenCalledWith('');

    // Student list item aria-pressed and descriptive alt
    const studentBtn = screen.getByRole('button', { name: /budi santoso/i });
    expect(studentBtn).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getAllByAltText('Budi Santoso').length).toBeGreaterThanOrEqual(1);

    // Null attendanceRate displays '-'
    expect(screen.getByText('-')).toBeInTheDocument();
    expect(screen.getByText('Total Hari Tercatat')).toBeInTheDocument();

    // Detail lists rendered
    expect(screen.getByText('Matematika')).toBeInTheDocument();
    expect(screen.getByText('Diskusi Kelompok')).toBeInTheDocument();
    expect(screen.getByText('Terlambat')).toBeInTheDocument();

    // External link SR hint
    expect(screen.getByText(/\(buka di tab baru\)/i)).toBeInTheDocument();
  });
});
