import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { TelegramNotificationTab } from '../../src/components/pages/admin/TelegramNotificationTab';
import type { TelegramConfig } from '../../src/hooks/useTelegramConfig';

const mockSaveConfig = vi.fn();
const mockSendTest = vi.fn();
const mockTriggerDailyReport = vi.fn();

let mockHookReturn: {
  config: TelegramConfig;
  saveConfig: typeof mockSaveConfig;
  saving: boolean;
  error: string | null;
  sendTest: typeof mockSendTest;
  triggerDailyReport: typeof mockTriggerDailyReport;
};

vi.mock('../../src/hooks/useTelegramConfig', () => ({
  useTelegramConfig: () => mockHookReturn,
}));

describe('TelegramNotificationTab', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSaveConfig.mockResolvedValue({ success: true });
    mockSendTest.mockResolvedValue(true);
    mockTriggerDailyReport.mockResolvedValue(true);
    mockHookReturn = {
      config: {
        enabled: true,
        chatId: '123456789',
        dailyReportTime: '17:00',
      },
      saveConfig: mockSaveConfig,
      saving: false,
      error: null,
      sendTest: mockSendTest,
      triggerDailyReport: mockTriggerDailyReport,
    };
  });

  it('renders 3-step setup guide and enables test/report buttons when saved config is valid', () => {
    render(<TelegramNotificationTab />);

    expect(screen.getByText('Cari @userinfobot')).toBeInTheDocument();
    expect(screen.getByText('Kirim pesan apa pun')).toBeInTheDocument();
    expect(screen.getByText('Salin angka "Id"')).toBeInTheDocument();
    expect(screen.getByText('Chat ID: 123456789')).toBeInTheDocument();

    expect(screen.getByRole('button', { name: 'Simpan Konfigurasi' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Kirim Pesan Uji Coba' })).not.toBeDisabled();
    expect(screen.getByRole('button', { name: 'Kirim Laporan Harian Sekarang' })).not.toBeDisabled();
  });

  it('shows dirty badge, disables test buttons while unsaved, and saves updated config', async () => {
    render(<TelegramNotificationTab />);

    const input = screen.getByLabelText('Telegram Chat ID');
    fireEvent.change(input, { target: { value: '987654321' } });
    fireEvent.click(screen.getByRole('button', { name: '18:00 WIB' }));

    expect(screen.getByText('Perubahan belum disimpan')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Kirim Pesan Uji Coba' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Kirim Laporan Harian Sekarang' })).toBeDisabled();

    const saveButton = screen.getByRole('button', { name: 'Simpan Konfigurasi' });
    expect(saveButton).not.toBeDisabled();
    fireEvent.click(saveButton);

    await waitFor(() => {
      expect(mockSaveConfig).toHaveBeenCalledWith({
        enabled: true,
        chatId: '987654321',
        dailyReportTime: '18:00',
      });
    });

    expect(screen.getByText('Konfigurasi Telegram berhasil disimpan.')).toBeInTheDocument();
  });

  it('shows inline validation error for malformed Chat ID and blocks saving', () => {
    render(<TelegramNotificationTab />);

    const input = screen.getByLabelText('Telegram Chat ID');
    fireEvent.change(input, { target: { value: '12-34' } });

    expect(screen.getByRole('alert')).toHaveTextContent('Format Chat ID tidak valid');
    expect(screen.getByRole('button', { name: 'Simpan Konfigurasi' })).toBeDisabled();
  });

  it('calls sendTest and triggerDailyReport when clicked on clean valid config', async () => {
    render(<TelegramNotificationTab />);

    fireEvent.click(screen.getByRole('button', { name: 'Kirim Pesan Uji Coba' }));
    await waitFor(() => expect(mockSendTest).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole('button', { name: 'Kirim Laporan Harian Sekarang' }));
    await waitFor(() => expect(mockTriggerDailyReport).toHaveBeenCalledTimes(1));
  });
});
