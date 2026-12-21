import { useState, useMemo, useCallback } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../../../services/supabase';
import { useAuth } from '../../../../hooks/useAuth';
import { useToast } from '../../../../hooks/useToast';
import { triggerSubtleConfetti } from '../../../../utils/confetti';
import { fetchAllPages } from '../../../../utils/fetchAllPages';
import { useSemester } from '../../../../contexts/SemesterContext';
import {
  Student,
  ClassItem,
  AcademicRecord,
  AttendanceRecord,
  ViolationRecord,
  QuizPointRecord,
  StudentHistoryData,
  StudentStats,
} from '../types';

export const useBrankasData = () => {
  const { user, isAdmin } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { activeAcademicYear } = useSemester();

  // Resolve academic year label
  const getAcademicYearLabel = useCallback((cls: Pick<ClassItem, 'academic_year'>): string => {
    return cls.academic_year || activeAcademicYear?.name || 'Belum diatur';
  }, [activeAcademicYear?.name]);

  // State Management
  const [activeTab, setActiveTab] = useState<'active' | 'archived'>('active');
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmArchiveClass, setConfirmArchiveClass] = useState<ClassItem | null>(null);
  const [confirmRestoreClass, setConfirmRestoreClass] = useState<ClassItem | null>(null);
  const [confirmText, setConfirmText] = useState('');
  const [detailClass, setDetailClass] = useState<ClassItem | null>(null);
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [studentSearchQuery, setStudentSearchQuery] = useState('');

  // 1. Fetch ALL classes (paginated to avoid 1000-row cap)
  const {
    data: allClasses = [],
    isLoading: loadingClasses,
    error: classesError,
    refetch: refetchClasses,
  } = useQuery<ClassItem[]>({
    queryKey: ['classes', 'all_classes_brankas', user?.id, isAdmin],
    queryFn: async () => {
      if (!user) return [];
      return fetchAllPages<ClassItem>((from, to) => {
        let query = supabase
          .from('classes')
          .select('*')
          .is('deleted_at', null)
          .order('name')
          .order('id', { ascending: true })
          .range(from, to);

        if (!isAdmin) {
          query = query.eq('user_id', user.id);
        }

        return query;
      });
    },
    enabled: !!user,
  });

  const sortedClassIds = useMemo(() => {
    return allClasses.map((c) => c.id).sort();
  }, [allClasses]);

  // 1b. Fetch student counts per class (paginated)
  const { data: studentCountMap = {} } = useQuery<Record<string, number>>({
    queryKey: ['students', 'brankas_counts', user?.id, isAdmin, sortedClassIds],
    queryFn: async () => {
      if (!user || sortedClassIds.length === 0) return {};
      const rows = await fetchAllPages<{ class_id: string | null }>((from, to) =>
        supabase
          .from('students')
          .select('class_id')
          .in('class_id', sortedClassIds)
          .is('deleted_at', null)
          .order('id', { ascending: true })
          .range(from, to)
      );
      const counts: Record<string, number> = {};
      rows.forEach((s) => {
        if (s.class_id) {
          counts[s.class_id] = (counts[s.class_id] || 0) + 1;
        }
      });
      return counts;
    },
    enabled: !!user && sortedClassIds.length > 0,
  });

  // Filter classes by active/archived tabs
  const activeClasses = useMemo(() => allClasses.filter((c) => !c.is_archived), [allClasses]);
  const archivedClasses = useMemo(() => allClasses.filter((c) => c.is_archived), [allClasses]);

  const totalArchivedStudents = useMemo(() => {
    return archivedClasses.reduce((sum, cls) => sum + (studentCountMap[cls.id] || 0), 0);
  }, [archivedClasses, studentCountMap]);

  const displayedClasses = useMemo(() => {
    const list = activeTab === 'active' ? activeClasses : archivedClasses;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter((c) => c.name.toLowerCase().includes(q));
  }, [activeTab, activeClasses, archivedClasses, searchQuery]);

  const handleTabSwitch = useCallback((tab: 'active' | 'archived') => {
    setActiveTab(tab);
    setSearchQuery('');
  }, []);

  // 2. Fetch students for the detailed class (paginated, including nis & nisn)
  const {
    data: classStudents = [],
    isLoading: loadingStudents,
    error: studentsError,
    refetch: refetchStudents,
  } = useQuery<Student[]>({
    queryKey: ['students', 'brankas_students', detailClass?.id],
    queryFn: async () => {
      if (!detailClass) return [];
      return fetchAllPages<Student>((from, to) =>
        supabase
          .from('students')
          .select('id, name, class_id, gender, avatar_url, nis, nisn')
          .eq('class_id', detailClass.id)
          .is('deleted_at', null)
          .order('name')
          .order('id', { ascending: true })
          .range(from, to)
      );
    },
    enabled: !!detailClass,
  });

  const displayedStudents = useMemo(() => {
    const q = studentSearchQuery.trim().toLowerCase();
    if (!q) return classStudents;
    return classStudents.filter((s) =>
      s.name.toLowerCase().includes(q) ||
      (s.nis && s.nis.toLowerCase().includes(q)) ||
      (s.nisn && s.nisn.toLowerCase().includes(q))
    );
  }, [classStudents, studentSearchQuery]);

  // 3. Fetch academic, attendance (active + archive), violations, and quiz points
  const {
    data: studentHistory,
    isLoading: loadingStudentHistory,
    error: historyError,
    refetch: refetchHistory,
  } = useQuery<StudentHistoryData | null>({
    queryKey: ['students', 'brankas_student_history', selectedStudent?.id],
    queryFn: async () => {
      if (!selectedStudent) return null;

      const studentId = selectedStudent.id;

      const [academics, activeAttendance, archivedAttendance, violations, quizPoints] = await Promise.all([
        fetchAllPages<AcademicRecord>((from, to) =>
          supabase
            .from('academic_records')
            .select('id, subject, score, assessment_name, notes, created_at')
            .eq('student_id', studentId)
            .is('deleted_at', null)
            .order('created_at', { ascending: false })
            .order('id', { ascending: true })
            .range(from, to)
        ),
        fetchAllPages<AttendanceRecord>((from, to) =>
          supabase
            .from('attendance')
            .select('id, date, status, notes')
            .eq('student_id', studentId)
            .is('deleted_at', null)
            .order('date', { ascending: false })
            .order('id', { ascending: true })
            .range(from, to)
        ),
        fetchAllPages<AttendanceRecord>((from, to) =>
          supabase
            .from('attendance_archive')
            .select('id, date, status, notes')
            .eq('student_id', studentId)
            .is('deleted_at', null)
            .order('date', { ascending: false })
            .order('id', { ascending: true })
            .range(from, to)
        ),
        fetchAllPages<ViolationRecord>((from, to) =>
          supabase
            .from('violations')
            .select('id, date, description, points, type')
            .eq('student_id', studentId)
            .is('deleted_at', null)
            .order('date', { ascending: false })
            .order('id', { ascending: true })
            .range(from, to)
        ),
        fetchAllPages<QuizPointRecord>((from, to) =>
          supabase
            .from('quiz_points')
            .select('id, quiz_name, points, category, created_at')
            .eq('student_id', studentId)
            .is('deleted_at', null)
            .order('created_at', { ascending: false })
            .order('id', { ascending: true })
            .range(from, to)
        ),
      ]);

      // Merge active and archived attendance, deduplicating by id (active takes precedence)
      const attendanceById = new Map<string, AttendanceRecord>();
      [...activeAttendance, ...archivedAttendance].forEach((row) => {
        if (row?.id && !attendanceById.has(row.id)) {
          attendanceById.set(row.id, row);
        }
      });
      const attendance = Array.from(attendanceById.values()).sort((a, b) =>
        String(b.date || '').localeCompare(String(a.date || ''))
      );

      return { academics, attendance, violations, quizPoints };
    },
    enabled: !!selectedStudent,
  });

  const invalidateBrankasQueries = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['classes'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard_data'] });
    queryClient.invalidateQueries({ queryKey: ['analytics_allowed_classes'] });
    queryClient.invalidateQueries({ queryKey: ['attendanceData'] });
    queryClient.invalidateQueries({ queryKey: ['classStudentCounts'] });
    queryClient.invalidateQueries({ queryKey: ['attendance-stats'] });
    queryClient.invalidateQueries({ queryKey: ['studentsForMassInput'] });
    queryClient.invalidateQueries({ queryKey: ['students'] });
  }, [queryClient]);

  // Mutation: Archive class (is_archived = true)
  const archiveMutation = useMutation({
    mutationFn: async (classId: string) => {
      const { data, error } = await supabase
        .from('classes')
        .update({ is_archived: true })
        .eq('id', classId)
        .is('deleted_at', null)
        .select('id');
      if (error) throw error;
      if (!data?.length) {
        throw new Error('Kelas tidak ditemukan, sudah dihapus, atau Anda tidak memiliki izin untuk mengarsipkannya.');
      }
    },
    onSuccess: () => {
      invalidateBrankasQueries();
      toast.success(`Kelas berhasil diamankan di Brankas!`);
      setConfirmArchiveClass(null);
      setConfirmText('');
      triggerSubtleConfetti();
    },
    onError: (err: Error) => {
      toast.error(`Gagal mengarsipkan: ${err.message}`);
    },
  });

  // Mutation: Restore class (is_archived = false)
  const restoreMutation = useMutation({
    mutationFn: async (classId: string) => {
      const { data, error } = await supabase
        .from('classes')
        .update({ is_archived: false })
        .eq('id', classId)
        .is('deleted_at', null)
        .select('id');
      if (error) throw error;
      if (!data?.length) {
        throw new Error('Kelas tidak ditemukan, sudah dihapus, atau Anda tidak memiliki izin untuk memulihkannya.');
      }
    },
    onSuccess: () => {
      invalidateBrankasQueries();
      toast.success(`Kelas berhasil dipulihkan ke Dashboard Aktif!`);
      setConfirmRestoreClass(null);
      triggerSubtleConfetti();
    },
    onError: (err: Error) => {
      toast.error(`Gagal memulihkan: ${err.message}`);
    },
  });

  const handleArchive = () => {
    if (!confirmArchiveClass || archiveMutation.isPending) return;
    if (confirmText.trim() !== 'ARSIP') {
      toast.warning("Silakan ketik 'ARSIP' dengan benar untuk mengonfirmasi.");
      return;
    }
    archiveMutation.mutate(confirmArchiveClass.id);
  };

  const handleRestore = () => {
    if (!confirmRestoreClass || restoreMutation.isPending) return;
    restoreMutation.mutate(confirmRestoreClass.id);
  };

  // Derive historical analytics for selected student
  const studentStats: StudentStats | null = useMemo(() => {
    if (!studentHistory) return null;
    const { academics, attendance, violations, quizPoints } = studentHistory;

    const avgScore = academics.length > 0
      ? Math.round(academics.reduce((sum: number, r) => sum + (Number(r.score) || 0), 0) / academics.length)
      : 0;

    const hadirCount = attendance.filter((a) => a.status === 'Hadir').length;
    const attendanceRate = attendance.length > 0
      ? Math.round((hadirCount / attendance.length) * 100)
      : null;

    const totalViolations = violations.reduce((sum: number, v) => sum + (Number(v.points) || 0), 0);
    const totalQuizPoints = quizPoints.reduce((sum: number, q) => sum + (Number(q.points) || 0), 0);

    return {
      avgScore,
      attendanceRate,
      totalViolations,
      totalQuizPoints,
      present: hadirCount,
      totalAttendance: attendance.length,
      sakit: attendance.filter((a) => a.status === 'Sakit').length,
      izin: attendance.filter((a) => a.status === 'Izin').length,
      alpha: attendance.filter((a) => a.status === 'Alpha').length,
    };
  }, [studentHistory]);

  return {
    user,
    activeTab,
    setActiveTab,
    searchQuery,
    setSearchQuery,
    confirmArchiveClass,
    setConfirmArchiveClass,
    confirmRestoreClass,
    setConfirmRestoreClass,
    confirmText,
    setConfirmText,
    detailClass,
    setDetailClass,
    selectedStudent,
    setSelectedStudent,
    studentSearchQuery,
    setStudentSearchQuery,
    loadingClasses,
    classesError,
    refetchClasses,
    allClasses,
    studentCountMap,
    activeClasses,
    archivedClasses,
    totalArchivedStudents,
    displayedClasses,
    handleTabSwitch,
    classStudents,
    loadingStudents,
    studentsError,
    refetchStudents,
    displayedStudents,
    studentHistory,
    loadingStudentHistory,
    historyError,
    refetchHistory,
    studentStats,
    archiveMutation,
    restoreMutation,
    handleArchive,
    handleRestore,
    getAcademicYearLabel,
  };
};
