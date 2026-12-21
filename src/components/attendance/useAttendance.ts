import { useEffect, useMemo, useState, useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../hooks/useToast';
import { useOfflineStatus } from '../../hooks/useOfflineStatus';
import { useUserSettings } from '../../hooks/useUserSettings';
import { useSemester } from '../../contexts/SemesterContext';
import { statusOptions } from '../../constants';
import { AttendanceStatus } from '../../types';
import { queryKeys } from '../../lib/queryKeys';
import { attendanceAutoFillService, getJakartaDateString, type MissingWeekday } from '../../services/attendanceAutoFillService';

import { useAttendanceState } from './hooks/useAttendanceState';
import { useAttendanceData } from './hooks/useAttendanceData';
import { useAttendanceActions } from './hooks/useAttendanceActions';
import { useAttendanceStreaks } from './useAttendanceStreaks';
import { useAttendanceAI } from './useAttendanceAI';
import { useAttendanceExport } from './useAttendanceExport';
import { useAttendanceContextGuard, type AttendanceContext } from './hooks/useAttendanceContextGuard';

const LOCKED_SEMESTER_MESSAGE = 'Semester ini sedang terkunci dan tidak dapat diubah.';

export const useAttendance = () => {
    const { user, isAdmin } = useAuth();
    const toast = useToast();
    const isOnline = useOfflineStatus();
    const { schoolName } = useUserSettings();
    const { activeSemester, getSemesterByDate, semesters } = useSemester();

    const today = getJakartaDateString();
    const yesterday = useMemo(() => {
        const [y, m, d] = today.split('-').map(Number);
        const yesterdayDate = new Date(y, m - 1, d - 1);
        return `${yesterdayDate.getFullYear()}-${String(yesterdayDate.getMonth() + 1).padStart(2, '0')}-${String(yesterdayDate.getDate()).padStart(2, '0')}`;
    }, [today]);

    const state = useAttendanceState(today);
    const {
        selectedSemesterId,
        setSelectedSemesterId,
        selectedDate,
        setSelectedDate,
        selectedClass,
    } = state;

    useEffect(() => { 
        if (activeSemester && !selectedSemesterId) {
            setSelectedSemesterId(activeSemester.id); 
        }
    }, [activeSemester, selectedSemesterId, setSelectedSemesterId]);

    const selectedSemester = useMemo(() => {
        if (!selectedSemesterId) return null;
        return semesters.find(s => s.id === selectedSemesterId) || null;
    }, [semesters, selectedSemesterId]);

    const isSelectedSemesterLocked = useMemo(() => {
        const dateSem = getSemesterByDate(selectedDate);
        const semId = dateSem?.id || selectedSemesterId || activeSemester?.id || null;
        return Boolean(dateSem?.is_locked || (activeSemester?.id === semId && activeSemester?.is_locked));
    }, [getSemesterByDate, selectedDate, selectedSemesterId, activeSemester]);

    useEffect(() => { 
        if (selectedSemester && (selectedDate < selectedSemester.start_date || selectedDate > selectedSemester.end_date)) {
            setSelectedDate(selectedSemester.start_date); 
        }
    }, [selectedDate, selectedSemester, setSelectedDate]);

    const data = useAttendanceData({
        user,
        isAdmin,
        selectedSemesterId: state.selectedSemesterId,
        selectedSemester,
        selectedClass: state.selectedClass,
        setSelectedClass: state.setSelectedClass,
        selectedDate: state.selectedDate,
        calendarMonth: state.calendarMonth,
        setAttendanceRecords: state.setAttendanceRecords,
        setSelectedStudents: state.setSelectedStudents,
        setIsDirty: state.setIsDirty,
        isDirty: state.isDirty,
    });

    const attendanceSummary = useMemo(() => {
        const s = statusOptions.reduce((acc, o) => ({ ...acc, [o.value]: 0 }), {} as Record<AttendanceStatus, number>);
        Object.values(state.attendanceRecords).forEach(r => { if (r.status) s[r.status]++; });
        return s;
    }, [state.attendanceRecords]);

    const unmarkedStudents = useMemo(() => 
        data.students.filter(s => !state.attendanceRecords[s.id]?.status), 
    [data.students, state.attendanceRecords]);

    const filteredStudents = useMemo(() => 
        data.students.filter(s => s.name.toLowerCase().includes(state.deferredSearchQuery.toLowerCase())), 
    [data.students, state.deferredSearchQuery]);

    const calendarSummaryRecords = useMemo(() => {
        const g = new Map<string, AttendanceStatus[]>();
        data.calendarAttendance.forEach((r: any) => { 
            const l = g.get(r.date) || []; 
            l.push(r.status as AttendanceStatus); 
            g.set(r.date, l); 
        });
        const priority = [AttendanceStatus.Alpha, AttendanceStatus.Sakit, AttendanceStatus.Izin, AttendanceStatus.Hadir, AttendanceStatus.Libur];
        return Array.from(g.entries()).map(([date, statuses]) => {
            const c: Record<string, number> = {}; 
            statuses.forEach(s => c[s] = (c[s] || 0) + 1);
            if (statuses.filter(s => s !== AttendanceStatus.Libur).length === 0) return { date, status: AttendanceStatus.Libur };
            let sel = AttendanceStatus.Hadir, max = -1;
            priority.forEach(s => { 
                const n = s === AttendanceStatus.Libur ? 0 : (c[s] || 0); 
                if (n > max) { max = n; sel = s; } 
            });
            return { date, status: sel };
        });
    }, [data.calendarAttendance]);

    const isHomeroom = useMemo(() => 
        !!state.selectedClass && data.teacherAssignments.some(a => a.class_id === state.selectedClass && a.assignment_role === 'homeroom'), 
    [state.selectedClass, data.teacherAssignments]);

    const { attendanceStreaks, attendanceHistory } = useAttendanceStreaks(user, data.students, state.selectedDate, selectedSemester, state.selectedClass);
    const selectedClassName = data.attendanceClasses.find((c) => c.id === state.selectedClass)?.name;
    const aiApi = useAttendanceAI(state.selectedClass, data.students, attendanceHistory, selectedClassName);
    const exportApi = useAttendanceExport(user, data.attendanceClasses, semesters, activeSemester);

    const actions = useAttendanceActions({
        user,
        selectedClass: state.selectedClass,
        selectedDate: state.selectedDate,
        students: data.students,
        attendanceRecords: state.attendanceRecords,
        setAttendanceRecords: state.setAttendanceRecords,
        selectedStudents: state.selectedStudents,
        setSelectedStudents: state.setSelectedStudents,
        noteText: state.noteText,
        setNoteText: state.setNoteText,
        setIsNoteModalOpen: state.setIsNoteModalOpen,
        unmarkedStudents,
        isOnline,
        localDirtyRef: data.localDirtyRef,
        initialSyncRef: data.initialSyncRef,
        toast,
        getSemesterByDate,
        selectedSemesterId: state.selectedSemesterId,
        activeSemester,
        isSelectedSemesterLocked,
        setIsResetModalOpen: state.setIsResetModalOpen,
        setIsSaveConfirmOpen: state.setIsSaveConfirmOpen,
        setIsDirty: state.setIsDirty,
    });

    const applyContext = (next: AttendanceContext) => {
        data.localDirtyRef.current = false;
        state.setIsDirty(false);
        state.setSelectedSemesterId(next.semesterId);
        state.setSelectedClass(next.classId);
        state.setSelectedDate(next.date);
        state.setCalendarMonth(next.date.slice(0, 7));
        state.setSelectedStudents(new Set());
        if (next.classId !== state.selectedClass) state.setSearchQuery('');
    };

    const queryClient = useQueryClient();
    const [missingWeekdays, setMissingWeekdays] = useState<MissingWeekday[]>([]);
    const [isAutoFilling, setIsAutoFilling] = useState(false);
    const [isAssistantDismissed, setIsAssistantDismissed] = useState(false);
    const context = { classId: state.selectedClass, date: state.selectedDate, semesterId: state.selectedSemesterId };
    const guard = useAttendanceContextGuard({
        ownerId: user?.id, context, isDirty: state.isDirty,
        isBusy: actions.isSaving || actions.isResetting || isAutoFilling,
        commit: applyContext, save: actions.handleSave,
    });
    const changeSemester = (semesterId: string | null) => {
        const semester = semesters.find(item => item.id === semesterId);
        const date = semester && (state.selectedDate < semester.start_date || state.selectedDate > semester.end_date) ? semester.start_date : state.selectedDate;
        const classes = data.classes.filter(item => isAdmin || item.user_id === user?.id || data.teacherAssignments.some(assignment => assignment.class_id === item.id && (!semesterId || assignment.semester_id === semesterId)));
        const classId = classes.some(item => item.id === state.selectedClass) ? state.selectedClass : classes[0]?.id ?? '';
        guard.requestContext({ classId, date, semesterId });
    };

    // Reset dismissed state if class changes
    useEffect(() => {
        setIsAssistantDismissed(false);
    }, [selectedClass]);

    const { students } = data;
    const studentIdsKey = useMemo(() => (students || []).map(s => s.id).sort().join(','), [students]);

    const checkMissingWeekdays = useCallback(async () => {
        if (!selectedClass || !students || students.length === 0) {
            setMissingWeekdays(prev => (prev.length > 0 ? [] : prev));
            return;
        }
        try {
            const studentIds = students.map(s => s.id);
            const missing = await attendanceAutoFillService.getMissingWeekdaysForClass(
                selectedClass,
                studentIds,
                today
            );
            setMissingWeekdays(missing.filter(day => day.date < today && day.date < selectedDate));
        } catch (err) {
            console.warn('Failed to check missing weekdays:', err);
        }
    }, [selectedClass, students, today, selectedDate]);

    useEffect(() => {
        if (!selectedClass || !students || students.length === 0) {
            setMissingWeekdays(prev => (prev.length > 0 ? [] : prev));
            return;
        }

        let isMounted = true;
        const studentIds = students.map(s => s.id);
        attendanceAutoFillService.getMissingWeekdaysForClass(
            selectedClass,
            studentIds,
            today
        ).then(missing => {
            if (isMounted) {
                setMissingWeekdays(missing.filter(day => day.date < today && day.date < selectedDate));
            }
        }).catch(err => {
            console.warn('Failed to check missing weekdays:', err);
        });

        return () => {
            isMounted = false;
        };
    }, [selectedClass, studentIdsKey, students, today, selectedDate]);

    const handleAutoFillWeekdays = useCallback(async () => {
        if (isSelectedSemesterLocked) {
            toast.error(LOCKED_SEMESTER_MESSAGE);
            return;
        }
        const targetDate = missingWeekdays.at(-1)?.date;
        if (!state.selectedClass || !targetDate || targetDate >= today || targetDate >= selectedDate || isAutoFilling) return;
        const targetSem = getSemesterByDate(targetDate);
        if (targetSem?.is_locked) {
            toast.error(LOCKED_SEMESTER_MESSAGE);
            return;
        }
        setIsAutoFilling(true);
        try {
            const res = await attendanceAutoFillService.autoFillWeeklyAttendance({
                classId: state.selectedClass,
                targetDate,
                notes: '[Auto-fill Cepat: Hadir]',
            });
            toast.success(`Berhasil mengisi ${res.total_inserted} data kehadiran sebagai Hadir!`);
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: ['attendanceData'] }),
                queryClient.invalidateQueries({ queryKey: ['attendanceCalendar'] }),
                queryClient.invalidateQueries({ queryKey: ['attendanceHistory'] }),
                queryClient.invalidateQueries({ queryKey: queryKeys.attendance.all }),
                queryClient.invalidateQueries({ queryKey: [...queryKeys.dashboard.all, 'attendance'] }),
                queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.attendanceWidget() }),
                queryClient.invalidateQueries({ queryKey: ['analyticsData'] }),
                queryClient.invalidateQueries({ queryKey: ['analytics_missing_weekdays'] }),
                queryClient.invalidateQueries({ queryKey: ['class-analytics-rpc-attendance'] }),
                queryClient.invalidateQueries({ queryKey: ['class-analytics-fallback-attendance'] }),
                queryClient.invalidateQueries({ queryKey: ['portalData'] }),
            ]);
            await checkMissingWeekdays();
        } catch (err: any) {
            console.error('Auto-fill failed:', err);
            toast.error(err.message || 'Gagal mengisi absensi otomatis');
        } finally {
            setIsAutoFilling(false);
        }
    }, [isSelectedSemesterLocked, getSemesterByDate, state.selectedClass, selectedDate, today, missingWeekdays, isAutoFilling, toast, queryClient, checkMissingWeekdays]);

    const isCurrentDateAutoFilled = useMemo(() => {
        return attendanceAutoFillService.isDateAutoFilled(state.attendanceRecords);
    }, [state.attendanceRecords]);

    const handleExport = async (format: 'pdf' | 'excel') => { 
        await exportApi.handleExport(format, schoolName); 
    };

    return {
        user, today, yesterday,
        ...state,
        selectedSemester,
        isSelectedSemesterLocked,
        ...data,
        ...actions,
        ...exportApi, 
        ...aiApi,
        ...guard,
        setSelectedClass: (classId: string) => guard.requestContext({ ...context, classId }),
        setSelectedDate: (date: string) => {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
            const withinSemester = !selectedSemester || (date >= selectedSemester.start_date && date <= selectedSemester.end_date);
            if (withinSemester) guard.requestContext({ ...context, date });
        },
        setSelectedSemesterId: changeSemester,
        attendanceSummary, 
        unmarkedStudents, 
        filteredStudents,
        calendarSummaryRecords, 
        attendanceStreaks,
        handleExport, 
        isOnline, 
        isHomeroom,
        missingWeekdays,
        isAutoFilling,
        isAssistantDismissed,
        setIsAssistantDismissed,
        handleAutoFillWeekdays,
        isCurrentDateAutoFilled,
        checkMissingWeekdays,
    };
};

export default useAttendance;
