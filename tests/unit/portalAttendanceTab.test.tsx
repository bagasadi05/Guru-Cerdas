import React from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PortalAttendanceTab } from '../../src/components/pages/portal/PortalAttendanceTab';
import type { AttendanceSummary, PortalAttendance } from '../../src/components/pages/portal/types';

const makeRecord = (
  id: string,
  date: string,
  status: PortalAttendance['status'],
  notes: string | null = null,
): PortalAttendance => ({
  id,
  date,
  status,
  notes,
  semester_id: 'sem-1',
});

describe('PortalAttendanceTab', () => {
  it('renders KPI totals, proportion bar, and strong-attendance insight when present rate >= 90% and 0 alpha', () => {
    const attendance: PortalAttendance[] = [
      makeRecord('a1', '2026-10-01', 'Hadir'),
      makeRecord('a2', '2026-10-02', 'Hadir'),
      makeRecord('a3', '2026-10-03', 'Hadir'),
      makeRecord('a4', '2026-10-04', 'Hadir'),
      makeRecord('a5', '2026-10-05', 'Hadir'),
      makeRecord('a6', '2026-10-06', 'Hadir'),
      makeRecord('a7', '2026-10-07', 'Hadir'),
      makeRecord('a8', '2026-10-08', 'Hadir'),
      makeRecord('a9', '2026-10-09', 'Hadir'),
      makeRecord('a10', '2026-10-10', 'Izin', 'Acara keluarga'),
    ];
    const summary: AttendanceSummary = { present: 9, permission: 1, sick: 0, absent: 0 };

    render(<PortalAttendanceTab attendance={attendance} summary={summary} />);

    expect(screen.getByText('10 hari tercatat')).toBeInTheDocument();
    expect(screen.getByLabelText('Proporsi kehadiran')).toBeInTheDocument();
    expect(screen.getByTitle('Hadir: 9 (90%)')).toBeInTheDocument();
    expect(screen.getByTitle('Izin: 1 (10%)')).toBeInTheDocument();
    expect(screen.getByText('Kehadiran sangat baik')).toBeInTheDocument();
    expect(screen.getByText(/Hadir 90% dengan 0 alpha\./)).toBeInTheDocument();
  });

  it('shows empty state insight and hides proportion bar when there are no attendance records', () => {
    const summary: AttendanceSummary = { present: 0, permission: 0, sick: 0, absent: 0 };

    render(<PortalAttendanceTab attendance={[]} summary={summary} />);

    expect(screen.queryByLabelText('Proporsi kehadiran')).not.toBeInTheDocument();
    expect(screen.getByText('Belum ada data kehadiran')).toBeInTheDocument();
    expect(screen.getByText('Presensi semester ini masih kosong.')).toBeInTheDocument();
  });

  it('surfaces alpha alert and sick/permission watch insights when thresholds are exceeded', () => {
    const attendance: PortalAttendance[] = [
      makeRecord('a1', '2026-10-01', 'Hadir'),
      makeRecord('a2', '2026-10-02', 'Sakit', 'Demam'),
      makeRecord('a3', '2026-10-03', 'Sakit', 'Demam'),
      makeRecord('a4', '2026-10-04', 'Sakit', 'Pemulihan'),
      makeRecord('a5', '2026-10-05', 'Alpha'),
      makeRecord('a6', '2026-10-06', 'Alpha'),
    ];
    const summary: AttendanceSummary = { present: 1, permission: 0, sick: 3, absent: 2 };

    render(<PortalAttendanceTab attendance={attendance} summary={summary} />);

    expect(screen.getByText('Perlu perhatian: catatan alpha')).toBeInTheDocument();
    expect(screen.getByText('2x alpha tercatat semester ini.')).toBeInTheDocument();
    expect(screen.getByText('Frekuensi sakit meningkat')).toBeInTheDocument();
    expect(screen.getByText('3x sakit tercatat semester ini.')).toBeInTheDocument();
  });
});
