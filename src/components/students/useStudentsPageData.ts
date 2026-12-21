import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../services/supabase';
import { ClassRow, SortConfig, StudentRow } from './types';
import { TeacherClassAssignmentRow, hasHomeroomAssignment } from '../../services/teacherAssignments';

import { fetchAllPages } from '../../utils/fetchAllPages';

interface ToastApi {
  error: (message: string) => void;
}

interface UseStudentsPageDataOptions {
  userId?: string;
  toast: ToastApi;
  isAdmin?: boolean;
  canViewAll?: boolean;
  activeSemesterId?: string;
}

const EMPTY_CLASSES: ClassRow[] = [];
const EMPTY_STUDENTS: StudentRow[] = [];
const EMPTY_ASSIGNMENTS: TeacherClassAssignmentRow[] = [];
const CLASS_COUNTS_CHUNK_SIZE = 50;

export const useStudentsPageData = ({
  userId,
  isAdmin = false,
  canViewAll = false,
  activeSemesterId,
}: UseStudentsPageDataOptions) => {
  const queryClient = useQueryClient();
  const [searchTerm, setSearchTerm] = useState('');
  const deferredSearchTerm = useDeferredValue(searchTerm);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [activeClassIdState, setActiveClassIdState] = useState<string>(() => {
    try {
      const searchParams = new URLSearchParams(window.location.search);
      const classFromUrl = searchParams.get('class');
      if (classFromUrl) return classFromUrl;
      return sessionStorage.getItem('guru_cerdas_active_class_id') || '';
    } catch {
      return '';
    }
  });

  const setActiveClassId = (id: string) => {
    try {
      if (id) {
        sessionStorage.setItem('guru_cerdas_active_class_id', id);
      }
    } catch {
      // ignore storage errors
    }
    setActiveClassIdState(id);
  };

  const [sortConfig, setSortConfig] = useState<SortConfig>({ key: 'name', direction: 'asc' });
  const [genderFilter, setGenderFilter] = useState<'all' | 'Laki-laki' | 'Perempuan'>('all');
  const [accessCodeFilter, setAccessCodeFilter] = useState<'all' | 'has_code' | 'no_code'>('all');

  const {
    data: userAssignments = EMPTY_ASSIGNMENTS,
    isLoading: isLoadingAssignments,
    isError: isAssignmentsError,
  } = useQuery({
    queryKey: ['teacherClassAssignments', userId, activeSemesterId],
    queryFn: async () => {
      if (!userId) return EMPTY_ASSIGNMENTS;

      let query = supabase
        .from('teacher_class_assignments')
        .select('id, teacher_user_id, class_id, semester_id, assignment_role, subject_name, notes, created_by, created_at, updated_at, deleted_at')
        .eq('teacher_user_id', userId)
        .is('deleted_at', null);

      if (activeSemesterId) {
        query = query.eq('semester_id', activeSemesterId);
      }

      if (typeof query.order === 'function') {
        query = query.order('created_at', { ascending: false }).order('id', { ascending: true });
      }

      const { data, error } = await query;

      if (error) throw new Error(error.message);
      return (data || EMPTY_ASSIGNMENTS) as TeacherClassAssignmentRow[];
    },
    enabled: !!userId,
  });

  const assignedClassIdsKey = useMemo(() => {
    return Array.from(new Set(userAssignments.map((a) => a.class_id).filter(Boolean))).sort().join(',');
  }, [userAssignments]);

  const {
    data: classesData,
    isLoading: isLoadingClasses,
    isError: isClassesError,
  } = useQuery({
    queryKey: ['classes', userId, isAdmin || canViewAll ? 'all' : assignedClassIdsKey, isAdmin, canViewAll],
    queryFn: async () => {
      if (!userId) return EMPTY_CLASSES;

      const assignedClassIds = Array.from(
        new Set(userAssignments.map((a) => a.class_id).filter(Boolean))
      ) as string[];

      let query = supabase
        .from('classes')
        .select('id, name, user_id, created_at, deleted_at')
        .is('deleted_at', null)
        .eq('is_archived', false);

      if (!isAdmin && !canViewAll) {
        if (assignedClassIds.length > 0) {
          query = query.or(`user_id.eq.${userId},id.in.(${assignedClassIds.map((id) => `"${id}"`).join(',')})`);
        } else {
          query = query.eq('user_id', userId);
        }
      }

      if (typeof query.order === 'function') {
        query = query.order('name').order('id', { ascending: true });
      }

      const { data, error } = await query;

      if (error) throw new Error(error.message);
      return (data || EMPTY_CLASSES) as unknown as ClassRow[];
    },
    // Non-admin/non-leadership teachers wait for assignments so classes aren't fetched
    // twice; admins and canViewAll users fetch all active classes immediately.
    enabled: !!userId && (isAdmin || canViewAll || (!isLoadingAssignments && !isAssignmentsError)),
  });

  const classes = classesData || EMPTY_CLASSES;
  const sortedClassIds = useMemo(
    () => Array.from(new Set(classes.map((c) => c.id).filter(Boolean))).sort(),
    [classes],
  );
  const sortedClassIdsKey = sortedClassIds.join(',');

  const activeClassId = useMemo(() => {
    if (!classes.length) return '';
    if (activeClassIdState && classes.some((c) => c.id === activeClassIdState)) {
      return activeClassIdState;
    }
    const savedClassId = (() => {
      try {
        const searchParams = new URLSearchParams(window.location.search);
        return searchParams.get('class') || sessionStorage.getItem('guru_cerdas_active_class_id');
      } catch {
        return null;
      }
    })();
    if (savedClassId && classes.some((c) => c.id === savedClassId)) {
      return savedClassId;
    }
    return classes[0]?.id || '';
  }, [classes, activeClassIdState]);

  const {
    data: studentsData,
    isLoading: isLoadingStudents,
    isError: isStudentsError,
  } = useQuery({
    queryKey: ['students', userId, activeClassId],
    queryFn: async () => {
      if (!userId || !activeClassId) return EMPTY_STUDENTS;

      let query = supabase
        .from('students')
        .select('id, name, user_id, class_id, gender, avatar_url, access_code, parent_name, parent_phone, nis, nisn, birth_date, created_at, deleted_at')
        .eq('class_id', activeClassId)
        .eq('status', 'active')
        .is('deleted_at', null);

      if (typeof query.order === 'function') {
        query = query.order('id', { ascending: true });
      }

      const { data, error } = await query;

      if (error) throw new Error(error.message);
      return (data || EMPTY_STUDENTS) as unknown as StudentRow[];
    },
    enabled: !!userId && !!activeClassId && !isClassesError && (isAdmin || canViewAll || !isAssignmentsError),
  });

  const students = studentsData || EMPTY_STUDENTS;

  const { data: classStudentCounts = {} } = useQuery({
    queryKey: ['classStudentCounts', userId, isAdmin, canViewAll, sortedClassIdsKey],
    queryFn: async () => {
      if (!userId || sortedClassIds.length === 0) return {};

      const counts: Record<string, number> = {};
      for (let i = 0; i < sortedClassIds.length; i += CLASS_COUNTS_CHUNK_SIZE) {
        const chunk = sortedClassIds.slice(i, i + CLASS_COUNTS_CHUNK_SIZE);
        const rows = await fetchAllPages<{ class_id: string | null }>(async (from, to) => {
          let query = supabase
            .from('students')
            .select('class_id')
            .eq('status', 'active')
            .is('deleted_at', null);

          if (typeof query.in === 'function') {
            query = query.in('class_id', chunk);
          }
          if (typeof query.order === 'function') {
            query = query.order('id', { ascending: true });
          }
          if (typeof query.range === 'function') {
            return query.range(from, to);
          }
          const result = await query;
          return result;
        });

        rows.forEach((row) => {
          if (row.class_id) {
            counts[row.class_id] = (counts[row.class_id] || 0) + 1;
          }
        });
      }

      return counts;
    },
    enabled: !!userId && sortedClassIds.length > 0 && !isClassesError,
  });

  const activeClass = classes.find((classItem) => classItem.id === activeClassId) || null;
  const canManageActiveClass = isAdmin || activeClass?.user_id === userId || hasHomeroomAssignment(userAssignments, activeClassId, activeSemesterId);
  const isLoading = isLoadingAssignments || isLoadingClasses || (!!activeClassId && isLoadingStudents);
  const isError = isAssignmentsError || isClassesError || (!!activeClassId && isStudentsError);
  const retryData = async () => {
    await queryClient.invalidateQueries({ queryKey: ['teacherClassAssignments', userId] });
    await queryClient.invalidateQueries({ queryKey: ['classes', userId] });
    await queryClient.invalidateQueries({ queryKey: ['students', userId] });
    await queryClient.invalidateQueries({ queryKey: ['classStudentCounts', userId] });
  };

  useEffect(() => {
    if (activeClassId) {
      try {
        sessionStorage.setItem('guru_cerdas_active_class_id', activeClassId);
      } catch {
        // ignore storage errors
      }
    }
  }, [activeClassId]);

  const studentsForActiveClass = useMemo(() => {
    let filtered = students;

    if (deferredSearchTerm) {
      const lowerTerm = deferredSearchTerm.toLowerCase();
      filtered = filtered.filter((student) =>
        student.name.toLowerCase().includes(lowerTerm) ||
        (student.access_code && student.access_code.toLowerCase().includes(lowerTerm)) ||
        (student.nis && student.nis.toLowerCase().includes(lowerTerm)) ||
        (student.nisn && student.nisn.toLowerCase().includes(lowerTerm)) ||
        (student.parent_name && student.parent_name.toLowerCase().includes(lowerTerm)),
      );
    }

    if (genderFilter !== 'all') {
      filtered = filtered.filter((student) => student.gender === genderFilter);
    }

    if (accessCodeFilter !== 'all') {
      filtered = filtered.filter((student) =>
        accessCodeFilter === 'has_code' ? !!student.access_code : !student.access_code,
      );
    }

    return [...filtered].sort((a, b) => {
      const aValue = a[sortConfig.key as keyof StudentRow];
      const bValue = b[sortConfig.key as keyof StudentRow];

      if (aValue === bValue) return 0;
      if (aValue === null || aValue === undefined) return 1;
      if (bValue === null || bValue === undefined) return -1;

      const comparison = String(aValue).localeCompare(String(bValue), 'id-ID', { numeric: true });
      return sortConfig.direction === 'asc' ? comparison : -comparison;
    });
  }, [accessCodeFilter, deferredSearchTerm, genderFilter, sortConfig, students]);

  const handleSort = (key: string) => {
    setSortConfig((current) => ({
      key,
      direction: current.key === key && current.direction === 'asc' ? 'desc' : 'asc',
    }));
  };

  return {
    searchTerm,
    setSearchTerm,
    viewMode,
    setViewMode,
    activeClassId,
    setActiveClassId,
    sortConfig,
    genderFilter,
    setGenderFilter,
    accessCodeFilter,
    setAccessCodeFilter,
    classes,
    classStudentCounts,
    students,
    userAssignments,
    activeClass,
    canManageActiveClass,
    studentsForActiveClass,
    isLoading,
    isError,
    retryData,
    handleSort,
  };
};
