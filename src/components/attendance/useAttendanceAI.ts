/**
 * @fileoverview useAttendanceAI — AI analysis for attendance data
 *
 * Extracted from useAttendance.ts to reduce complexity.
 * Handles AI analysis modal state and attendance analysis via OpenRouter.
 */

import { useEffect, useRef, useState } from 'react';
import { generateGeminiJson } from '../../services/geminiService';
import { useToast } from '../../hooks/useToast';
import { AiAnalysis, AttendanceRow, StudentRow } from '../../types';

export const useAttendanceAI = (
  selectedClass: string,
  students: StudentRow[],
  attendanceHistory: AttendanceRow[],
  className?: string,
) => {
  const toast = useToast();
  const [isAiModalOpen, setIsAiModalOpen] = useState(false);
  const [aiAnalysisResult, setAiAnalysisResult] = useState<AiAnalysis | null>(null);
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const requestIdRef = useRef(0);
  const activeClassRef = useRef(selectedClass);
  const isMountedRef = useRef(true);

  useEffect(() => {
    activeClassRef.current = selectedClass;
  }, [selectedClass]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      requestIdRef.current += 1;
    };
  }, []);

  const handleAnalyzeAttendance = async () => {
    if (isAiLoading) return;
    if (!selectedClass || !students || students.length === 0) return;

    const requestId = ++requestIdRef.current;
    const requestedClass = selectedClass;
    const displayClass = className || selectedClass;

    setIsAiLoading(true);
    setIsAiModalOpen(true);
    setAiAnalysisResult(null);
    setAiError(null);

    try {
      const historyText = attendanceHistory
        .map((r: AttendanceRow) => `${r.date}: Student ID ${r.student_id} is ${r.status}`)
        .join('\n');

      const prompt = `Lakukan analisis data kehadiran historis untuk Kelas ${displayClass} berikut:
Daftar Siswa: ${students.map(s => `ID: ${s.id}, Nama: ${s.name}`).join('; ')}
Data Riwayat Absensi:
${historyText || 'Tidak ada riwayat absensi.'}

Berikan analisis dalam format JSON murni yang sesuai dengan schema TypeScript:
{
  "perfect_attendance": ["nama siswa yang hadir sempurna"],
  "frequent_absentees": [{"student_name": "nama", "absent_days": jumlah_hari}],
  "pattern_warnings": [{"pattern_description": "deskripsi pola", "implicated_students": ["nama siswa"]}]
}`;

      const jsonData = await generateGeminiJson<AiAnalysis>(prompt, undefined, 'insight');
      if (
        !isMountedRef.current ||
        requestIdRef.current !== requestId ||
        activeClassRef.current !== requestedClass
      ) {
        return;
      }
      setAiAnalysisResult(jsonData);
    } catch (err: unknown) {
      if (
        !isMountedRef.current ||
        requestIdRef.current !== requestId ||
        activeClassRef.current !== requestedClass
      ) {
        return;
      }
      const message = 'Gagal menganalisis data. Coba lagi dalam beberapa saat.';
      setAiError(message);
      toast.error(message);
      console.error(err);
    } finally {
      if (isMountedRef.current && requestIdRef.current === requestId) {
        setIsAiLoading(false);
      }
    }
  };

  return {
    isAiModalOpen,
    setIsAiModalOpen,
    aiAnalysisResult,
    setAiAnalysisResult,
    isAiLoading,
    setIsAiLoading,
    aiError,
    setAiError,
    handleAnalyzeAttendance,
  };
};
