import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ImportPreviewModal } from '../../src/components/pages/mass-input/components/ImportPreviewModal';

const STUDENTS = [
  { id: 'stu-1', name: 'Ahmad Fauzi' },
  { id: 'stu-2', name: 'Siti Aisyah' },
  { id: 'stu-3', name: 'Budi Santoso' },
];

describe('ImportPreviewModal', () => {
  it('displays exact/fuzzy/unmatched summary, match distribution bar, and applies normalized scores', async () => {
    const onConfirm = vi.fn();
    const onClose = vi.fn();

    render(
      <ImportPreviewModal
        isOpen
        onClose={onClose}
        onConfirm={onConfirm}
        students={STUDENTS}
        parsedData={[
          { name: 'Ahmad Fauzi', score: '88,5' },
          { name: 'Siti Aisyah Putri', score: 92 },
          { name: 'Nama Asing Tidak Cocok', score: 75 },
        ]}
      />,
    );

    await waitFor(() => {
      expect(screen.getByLabelText('Ringkasan kecocokan impor')).toBeInTheDocument();
    });

    expect(screen.getByText('Sempurna (100%)')).toBeInTheDocument();
    expect(screen.getByText('Tidak Cocok')).toBeInTheDocument();
    expect(screen.getByText(/Siap impor:/)).toBeInTheDocument();

    const applyButton = screen.getByRole('button', { name: 'Terapkan Nilai' });
    expect(applyButton).not.toBeDisabled();
    fireEvent.click(applyButton);

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onConfirm).toHaveBeenCalledWith({
      'stu-1': '88.5',
      'stu-2': '92',
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('blocks applying when a matched row has an invalid score (>100) and unblocks after editing', async () => {
    const onConfirm = vi.fn();
    const onClose = vi.fn();

    render(
      <ImportPreviewModal
        isOpen
        onClose={onClose}
        onConfirm={onConfirm}
        students={STUDENTS}
        parsedData={[{ name: 'Ahmad Fauzi', score: '150' }]}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('Format Nilai Tidak Valid')).toBeInTheDocument();
    });

    const applyButton = screen.getByRole('button', { name: 'Terapkan Nilai' });
    expect(applyButton).toBeDisabled();

    const scoreInput = screen.getByDisplayValue('150');
    fireEvent.change(scoreInput, { target: { value: '95' } });

    expect(screen.queryByText('Format Nilai Tidak Valid')).not.toBeInTheDocument();
    expect(applyButton).not.toBeDisabled();
    fireEvent.click(applyButton);

    expect(onConfirm).toHaveBeenCalledWith({ 'stu-1': '95' });
  });

  it('warns on duplicate student mapping and allows manual override', async () => {
    const onConfirm = vi.fn();
    const onClose = vi.fn();

    render(
      <ImportPreviewModal
        isOpen
        onClose={onClose}
        onConfirm={onConfirm}
        students={STUDENTS}
        parsedData={[
          { name: 'Ahmad Fauzi', score: '80' },
          { name: 'Ahmad Fauzi', score: '90' },
        ]}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('Duplikasi Siswa Terdeteksi')).toBeInTheDocument();
    });

    expect(screen.getByText(/1 siswa duplikat/)).toBeInTheDocument();

    const selects = screen.getAllByRole('combobox');
    fireEvent.change(selects[1], { target: { value: 'stu-3' } });

    expect(screen.queryByText('Duplikasi Siswa Terdeteksi')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Terapkan Nilai' }));
    expect(onConfirm).toHaveBeenCalledWith({
      'stu-1': '80',
      'stu-3': '90',
    });
  });
});
