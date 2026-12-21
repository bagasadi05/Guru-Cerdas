import React, { useState, useMemo, useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../../../hooks/useAuth';
import {
    getAllDeletedItems,
    SoftDeleteEntity,
    DeletedItem,
} from '../../../../services/SoftDeleteService';
import {
    Users,
    BookOpen,
    ClipboardCheck,
    FileText,
    ShieldAlert,
    Star,
    BarChart3,
    CalendarDays,
    MessageSquare,
    GraduationCap,
    Trophy,
    School,
    Megaphone,
    FolderKanban,
    Calendar,
    Settings,
    BookMarked,
    UserCheck,
    HeartHandshake,
    CalendarClock,
    Sparkles,
} from 'lucide-react';

// Entity configuration
export const entityConfig: Partial<Record<SoftDeleteEntity, {
    label: string;
    labelPlural: string;
    icon: React.ReactNode;
    color: string;
    bgColor: string;
    borderColor: string;
}>> = {
    students: {
        label: 'Siswa',
        labelPlural: 'Siswa',
        icon: <Users className="w-4 h-4" />,
        color: 'text-blue-700 dark:text-blue-400',
        bgColor: 'bg-blue-500/10',
        borderColor: 'border-blue-500/20',
    },
    classes: {
        label: 'Kelas',
        labelPlural: 'Kelas',
        icon: <BookOpen className="w-4 h-4" />,
        color: 'text-purple-700 dark:text-purple-400',
        bgColor: 'bg-purple-500/10',
        borderColor: 'border-purple-500/20',
    },
    attendance: {
        label: 'Absensi',
        labelPlural: 'Absensi',
        icon: <ClipboardCheck className="w-4 h-4" />,
        color: 'text-green-700 dark:text-green-400',
        bgColor: 'bg-green-500/10',
        borderColor: 'border-green-500/20',
    },
    tasks: {
        label: 'Tugas',
        labelPlural: 'Tugas',
        icon: <FileText className="w-4 h-4" />,
        color: 'text-amber-700 dark:text-amber-400',
        bgColor: 'bg-amber-500/10',
        borderColor: 'border-amber-500/20',
    },
    violations: {
        label: 'Pelanggaran',
        labelPlural: 'Pelanggaran',
        icon: <ShieldAlert className="w-4 h-4" />,
        color: 'text-red-700 dark:text-red-400',
        bgColor: 'bg-red-500/10',
        borderColor: 'border-red-500/20',
    },
    quiz_points: {
        label: 'Poin',
        labelPlural: 'Poin',
        icon: <Star className="w-4 h-4" />,
        color: 'text-amber-700 dark:text-amber-400',
        bgColor: 'bg-amber-500/10',
        borderColor: 'border-amber-500/20',
    },
    academic_records: {
        label: 'Nilai',
        labelPlural: 'Nilai',
        icon: <BarChart3 className="w-4 h-4" />,
        color: 'text-indigo-700 dark:text-indigo-400',
        bgColor: 'bg-indigo-500/10',
        borderColor: 'border-indigo-500/20',
    },
    reports: {
        label: 'Laporan',
        labelPlural: 'Laporan',
        icon: <FileText className="w-4 h-4" />,
        color: 'text-cyan-700 dark:text-cyan-400',
        bgColor: 'bg-cyan-500/10',
        borderColor: 'border-cyan-500/20',
    },
    schedules: {
        label: 'Jadwal',
        labelPlural: 'Jadwal',
        icon: <CalendarDays className="w-4 h-4" />,
        color: 'text-orange-700 dark:text-orange-400',
        bgColor: 'bg-orange-500/10',
        borderColor: 'border-orange-500/20',
    },
    communications: {
        label: 'Komunikasi',
        labelPlural: 'Komunikasi',
        icon: <MessageSquare className="w-4 h-4" />,
        color: 'text-teal-700 dark:text-teal-400',
        bgColor: 'bg-teal-500/10',
        borderColor: 'border-teal-500/20',
    },
    homework: {
        label: 'PR',
        labelPlural: 'PR',
        icon: <BookMarked className="w-4 h-4" />,
        color: 'text-violet-700 dark:text-violet-400',
        bgColor: 'bg-violet-500/10',
        borderColor: 'border-violet-500/20',
    },
    extracurriculars: {
        label: 'Ekskul',
        labelPlural: 'Ekskul',
        icon: <GraduationCap className="w-4 h-4" />,
        color: 'text-pink-700 dark:text-pink-400',
        bgColor: 'bg-pink-500/10',
        borderColor: 'border-pink-500/20',
    },
    student_extracurriculars: {
        label: 'Anggota Ekskul',
        labelPlural: 'Anggota Ekskul',
        icon: <UserCheck className="w-4 h-4" />,
        color: 'text-pink-700 dark:text-pink-400',
        bgColor: 'bg-pink-500/10',
        borderColor: 'border-pink-500/20',
    },
    extracurricular_attendance: {
        label: 'Absensi Ekskul',
        labelPlural: 'Absensi Ekskul',
        icon: <ClipboardCheck className="w-4 h-4" />,
        color: 'text-emerald-700 dark:text-emerald-400',
        bgColor: 'bg-emerald-500/10',
        borderColor: 'border-emerald-500/20',
    },
    extracurricular_grades: {
        label: 'Nilai Ekskul',
        labelPlural: 'Nilai Ekskul',
        icon: <BarChart3 className="w-4 h-4" />,
        color: 'text-fuchsia-700 dark:text-fuchsia-400',
        bgColor: 'bg-fuchsia-500/10',
        borderColor: 'border-fuchsia-500/20',
    },
    extracurricular_students: {
        label: 'Siswa Ekskul',
        labelPlural: 'Siswa Ekskul',
        icon: <Users className="w-4 h-4" />,
        color: 'text-rose-700 dark:text-rose-400',
        bgColor: 'bg-rose-500/10',
        borderColor: 'border-rose-500/20',
    },
    student_achievements: {
        label: 'Prestasi',
        labelPlural: 'Prestasi',
        icon: <Trophy className="w-4 h-4" />,
        color: 'text-yellow-700 dark:text-yellow-400',
        bgColor: 'bg-yellow-500/10',
        borderColor: 'border-yellow-500/20',
    },
    student_development_analyses: {
        label: 'Analisis Siswa',
        labelPlural: 'Analisis Siswa',
        icon: <Sparkles className="w-4 h-4" />,
        color: 'text-cyan-700 dark:text-cyan-400',
        bgColor: 'bg-cyan-500/10',
        borderColor: 'border-cyan-500/20',
    },
    attitude_records: {
        label: 'Catatan Sikap',
        labelPlural: 'Catatan Sikap',
        icon: <HeartHandshake className="w-4 h-4" />,
        color: 'text-teal-700 dark:text-teal-400',
        bgColor: 'bg-teal-500/10',
        borderColor: 'border-teal-500/20',
    },
    school_info: {
        label: 'Info Sekolah',
        labelPlural: 'Info Sekolah',
        icon: <School className="w-4 h-4" />,
        color: 'text-sky-700 dark:text-sky-400',
        bgColor: 'bg-sky-500/10',
        borderColor: 'border-sky-500/20',
    },
    announcements: {
        label: 'Pengumuman',
        labelPlural: 'Pengumuman',
        icon: <Megaphone className="w-4 h-4" />,
        color: 'text-rose-700 dark:text-rose-400',
        bgColor: 'bg-rose-500/10',
        borderColor: 'border-rose-500/20',
    },
    academic_years: {
        label: 'Tahun Ajaran',
        labelPlural: 'Tahun Ajaran',
        icon: <Calendar className="w-4 h-4" />,
        color: 'text-lime-700 dark:text-lime-400',
        bgColor: 'bg-lime-500/10',
        borderColor: 'border-lime-500/20',
    },
    semesters: {
        label: 'Semester',
        labelPlural: 'Semester',
        icon: <FolderKanban className="w-4 h-4" />,
        color: 'text-emerald-700 dark:text-emerald-400',
        bgColor: 'bg-emerald-500/10',
        borderColor: 'border-emerald-500/20',
    },
    user_settings: {
        label: 'Pengaturan',
        labelPlural: 'Pengaturan',
        icon: <Settings className="w-4 h-4" />,
        color: 'text-slate-700 dark:text-slate-300',
        bgColor: 'bg-slate-500/10',
        borderColor: 'border-slate-500/20',
    },
    ph_schedules: {
        label: 'Jadwal PH',
        labelPlural: 'Jadwal PH',
        icon: <CalendarClock className="w-4 h-4" />,
        color: 'text-orange-700 dark:text-orange-400',
        bgColor: 'bg-orange-500/10',
        borderColor: 'border-orange-500/20',
    },
};

// Sorting options
export type SortOption = 'newest' | 'oldest' | 'expiring' | 'name_asc' | 'name_desc' | 'remaining';

export const sortOptions: { value: SortOption; label: string }[] = [
    { value: 'newest', label: 'Terbaru Dihapus' },
    { value: 'oldest', label: 'Terlama Dihapus' },
    { value: 'expiring', label: 'Segera Dihapus' },
    { value: 'remaining', label: 'Sisa Waktu' },
    { value: 'name_asc', label: 'Nama A-Z' },
    { value: 'name_desc', label: 'Nama Z-A' },
];

// Safely read a string field from soft-deleted item payloads.
const field = (data: Record<string, unknown>, ...keys: string[]): string => {
    for (const key of keys) {
        const value = data[key];
        if (value !== null && value !== undefined && value !== '') {
            return String(value);
        }
    }
    return '';
};

// Get display name for an item
export function getItemDisplayName(item: DeletedItem): string {
    const data = item.data;
    switch (item.entity) {
        case 'students':
            return field(data, 'name', 'nama') || 'Siswa';
        case 'classes':
            return field(data, 'name', 'nama') || 'Kelas';
        case 'attendance':
            return `Absensi ${field(data, 'date', 'tanggal')}`;
        case 'tasks':
            return field(data, 'title', 'judul') || 'Tugas';
        case 'violations':
            return field(data, 'description', 'jenis') || 'Pelanggaran';
        case 'quiz_points':
            return field(data, 'activity', 'keterangan') || 'Poin';
        case 'academic_records':
            return field(data, 'subject', 'mapel') || 'Nilai';
        case 'reports':
            return field(data, 'title', 'judul') || 'Laporan';
        case 'schedules':
            return `${field(data, 'subject')} ${field(data, 'day')}`.trim();
        case 'communications':
            return field(data, 'message').substring(0, 50) || 'Komunikasi';
        case 'homework':
            return field(data, 'title', 'judul') || 'PR';
        case 'extracurriculars':
            return field(data, 'name', 'nama') || 'Ekskul';
        case 'student_extracurriculars':
            return 'Anggota Ekskul';
        case 'extracurricular_attendance':
            return `Absensi ${field(data, 'date')}`;
        case 'extracurricular_grades':
            return `${field(data, 'grade')} - ${field(data, 'student_name')}`;
        case 'extracurricular_students':
            return field(data, 'name') || 'Siswa Ekskul';
        case 'student_achievements':
            return field(data, 'title', 'judul') || 'Prestasi';
        case 'student_development_analyses':
            return 'Analisis Perkembangan';
        case 'attitude_records':
            return field(data, 'aspect', 'category', 'notes', 'description') || 'Catatan Sikap';
        case 'school_info':
            return field(data, 'school_name') || 'Info Sekolah';
        case 'announcements':
            return field(data, 'title', 'judul') || 'Pengumuman';
        case 'academic_years':
            return field(data, 'name') || 'Tahun Ajaran';
        case 'semesters':
            return field(data, 'name') || 'Semester';
        case 'user_settings':
            return 'Pengaturan User';
        case 'ph_schedules':
            return field(data, 'title', 'subject', 'topic') || 'Jadwal PH';
        default:
            return 'Item';
    }
}

// Get additional info for an item
export function getItemSubtitle(item: DeletedItem): string {
    const data = item.data;
    switch (item.entity) {
        case 'students':
            return field(data, 'class_name', 'nis');
        case 'classes':
            return `${field(data, 'student_count') || 0} siswa`;
        case 'attendance':
            return field(data, 'status');
        case 'tasks':
            return field(data, 'due_date', 'deadline');
        case 'violations':
            return `${field(data, 'points') || 0} poin`;
        case 'quiz_points':
            return `${field(data, 'points') || 0} poin`;
        case 'academic_records':
            return field(data, 'assessment_name', 'keterangan');
        case 'reports':
            return field(data, 'category');
        case 'schedules':
            return `${field(data, 'start_time')}-${field(data, 'end_time')}`;
        case 'communications':
            return field(data, 'sender');
        case 'homework':
            return field(data, 'subject');
        case 'extracurriculars':
            return field(data, 'category');
        case 'attitude_records':
            return field(data, 'date', 'predicate', 'rating');
        case 'student_achievements':
            return `${field(data, 'category')} - ${field(data, 'level')}`;
        case 'school_info':
            return field(data, 'school_address');
        case 'announcements':
            return field(data, 'date');
        case 'academic_years':
            return `${field(data, 'start_date')} - ${field(data, 'end_date')}`;
        case 'semesters':
            return field(data, 'semester_number');
        case 'ph_schedules':
            return field(data, 'date', 'ph_date', 'subject');
        default:
            return '';
    }
}

export function getViolationRiskBadge(item: DeletedItem): string | null {
    if (item.entity !== 'violations') return null;
    const points = Number(field(item.data, 'points') || 0);
    if (Number.isNaN(points)) return null;
    return points >= 50 ? 'Risiko Tinggi' : null;
}

// Format relative time
export const formatDeletedTime = (dateStr: string) => {
    const date = new Date(dateStr);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

    if (diffDays === 0) return 'Hari ini';
    if (diffDays === 1) return 'Kemarin';
    if (diffDays < 7) return `${diffDays} hari lalu`;
    if (diffDays < 30) return `${Math.floor(diffDays / 7)} minggu lalu`;
    return date.toLocaleDateString('id-ID');
};

export const useTrashData = () => {
    const { user } = useAuth();

    // UI and selection states
    const [searchQuery, setSearchQuery] = useState('');
    const [filterEntity, setFilterEntityState] = useState<SoftDeleteEntity | 'all'>('all');
    const [rawSelectedItems, setSelectedItems] = useState<Set<string>>(new Set());
    const [sortBy, setSortBy] = useState<SortOption>('newest');
    const [showExpiringOnly, setShowExpiringOnly] = useState(false);

    // Modal triggers states
    const [confirmDeleteId, setConfirmDeleteIdState] = useState<string | null>(null);
    const [cachedDeleteItem, setCachedDeleteItem] = useState<DeletedItem | null>(null);
    const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
    const [viewDetailItem, setViewDetailItem] = useState<DeletedItem | null>(null);
    const [confirmEmptyTrash, setConfirmEmptyTrash] = useState(false);
    const [confirmRestoreAll, setConfirmRestoreAll] = useState(false);
    const [confirmRestoreEntity, setConfirmRestoreEntity] = useState<SoftDeleteEntity | null>(null);
    const [showInfo, setShowInfo] = useState(false);

    // Query data
    const { data: allDeletedItems = [], isLoading, isError, error, refetch } = useQuery({
        queryKey: ['deleted-items', user?.id],
        queryFn: () => getAllDeletedItems(user!.id),
        enabled: !!user,
        staleTime: 30_000,
    });

    // Reset selection synchronously when changing filter entity
    const setFilterEntity = useCallback((entity: SoftDeleteEntity | 'all') => {
        setFilterEntityState(entity);
        setSelectedItems(new Set());
    }, []);

    // Filter out ghost selections synchronously when items are deleted or restored
    const selectedItems = useMemo(() => {
        if (rawSelectedItems.size === 0) return rawSelectedItems;
        const validIds = new Set(allDeletedItems.map(i => i.id));
        const next = new Set([...rawSelectedItems].filter(id => validIds.has(id)));
        return next.size === rawSelectedItems.size ? rawSelectedItems : next;
    }, [rawSelectedItems, allDeletedItems]);

    // Client-side filtering based on entity configuration
    const visibleItems = useMemo(() => {
        if (filterEntity === 'all') return allDeletedItems;
        return allDeletedItems.filter(item => item.entity === filterEntity);
    }, [allDeletedItems, filterEntity]);

    // Complex filters, search, and sorting
    const filteredItems = useMemo(() => {
        const items = visibleItems.filter(item => {
            if (filterEntity !== 'all' && item.entity !== filterEntity) {
                return false;
            }
            if (showExpiringOnly && item.daysRemaining > 7) {
                return false;
            }
            if (searchQuery) {
                const displayName = getItemDisplayName(item).toLowerCase();
                const subtitle = getItemSubtitle(item).toLowerCase();
                const entityLabel = (entityConfig[item.entity]?.label || item.entity).toLowerCase();
                const searchTarget = `${displayName} ${subtitle} ${entityLabel}`;
                if (!searchTarget.includes(searchQuery.toLowerCase())) {
                    return false;
                }
            }
            return true;
        });

        // Apply sorting
        items.sort((a, b) => {
            switch (sortBy) {
                case 'newest':
                    return new Date(b.deletedAt).getTime() - new Date(a.deletedAt).getTime();
                case 'oldest':
                    return new Date(a.deletedAt).getTime() - new Date(b.deletedAt).getTime();
                case 'expiring':
                case 'remaining':
                    return a.daysRemaining - b.daysRemaining;
                case 'name_asc':
                    return getItemDisplayName(a).localeCompare(getItemDisplayName(b), 'id-ID');
                case 'name_desc':
                    return getItemDisplayName(b).localeCompare(getItemDisplayName(a), 'id-ID');
                default:
                    return 0;
            }
        });

        return items;
    }, [visibleItems, filterEntity, searchQuery, sortBy, showExpiringOnly]);

    // Group items by entity
    const groupedItems = useMemo(() => {
        const groups: Record<string, DeletedItem[]> = {};

        filteredItems.forEach(item => {
            if (!groups[item.entity]) {
                groups[item.entity] = [];
            }
            groups[item.entity].push(item);
        });

        return groups;
    }, [filteredItems]);

    // Single-pass stats compilation
    const stats = useMemo(() => {
        const base: Record<string, number> = {
            total: allDeletedItems.length,
            expiringToday: 0,
            expiringThisWeek: 0,
        };
        for (const item of allDeletedItems) {
            base[item.entity] = (base[item.entity] || 0) + 1;
            if (item.daysRemaining <= 1) base.expiringToday++;
            if (item.daysRemaining <= 7) base.expiringThisWeek++;
        }
        return base;
    }, [allDeletedItems]);

    // Toggle items selection
    const toggleSelect = (id: string) => {
        const newSelected = new Set(selectedItems);
        if (newSelected.has(id)) {
            newSelected.delete(id);
        } else {
            newSelected.add(id);
        }
        setSelectedItems(newSelected);
    };

    // Select all visible
    const selectAll = () => {
        if (selectedItems.size === filteredItems.length) {
            setSelectedItems(new Set());
        } else {
            setSelectedItems(new Set(filteredItems.map(i => i.id)));
        }
    };

    // Get selected items as array
    const selectedItemsArray = useMemo(() => {
        return filteredItems.filter(i => selectedItems.has(i.id));
    }, [filteredItems, selectedItems]);

    const restoreEntityItems = useMemo(() => {
        if (!confirmRestoreEntity) return [];
        return groupedItems[confirmRestoreEntity] || [];
    }, [confirmRestoreEntity, groupedItems]);

    const hasActiveFilters = Boolean(searchQuery || filterEntity !== 'all' || showExpiringOnly);

    // Cache itemToDelete synchronously when opening the delete confirmation modal
    const setConfirmDeleteId = useCallback((id: string | null) => {
        setConfirmDeleteIdState(id);
        if (id) {
            const found = visibleItems.find(i => i.id === id) || allDeletedItems.find(i => i.id === id) || null;
            setCachedDeleteItem(found);
        } else {
            setCachedDeleteItem(null);
        }
    }, [visibleItems, allDeletedItems]);

    const itemToDelete = confirmDeleteId
        ? visibleItems.find(i => i.id === confirmDeleteId) || allDeletedItems.find(i => i.id === confirmDeleteId) || cachedDeleteItem
        : null;

    return {
        isLoading,
        isError,
        error,
        refetch,
        allDeletedItems,
        visibleItems,
        filteredItems,
        groupedItems,
        stats,
        searchQuery,
        setSearchQuery,
        filterEntity,
        setFilterEntity,
        selectedItems,
        setSelectedItems,
        sortBy,
        setSortBy,
        showExpiringOnly,
        setShowExpiringOnly,
        confirmDeleteId,
        setConfirmDeleteId,
        confirmBulkDelete,
        setConfirmBulkDelete,
        viewDetailItem,
        setViewDetailItem,
        confirmEmptyTrash,
        setConfirmEmptyTrash,
        confirmRestoreAll,
        setConfirmRestoreAll,
        confirmRestoreEntity,
        setConfirmRestoreEntity,
        showInfo,
        setShowInfo,
        toggleSelect,
        selectAll,
        selectedItemsArray,
        restoreEntityItems,
        hasActiveFilters,
        itemToDelete,
    };
};
