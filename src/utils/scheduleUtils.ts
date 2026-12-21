export const daysOfWeek: string[] = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

export function timeToMinutes(time: string): number {
    if (!time) return 0;
    const [hStr = '0', mStr = '0'] = time.trim().split(':');
    const h = Number.parseInt(hStr, 10);
    const m = Number.parseInt(mStr, 10);
    if (Number.isNaN(h) || Number.isNaN(m)) return 0;
    return h * 60 + m;
}

export const toMinutes = timeToMinutes;

export function getAcademicYearLabel(date: Date = new Date()): string {
    const year = date.getFullYear();
    const month = date.getMonth() + 1; // 1-12
    return month >= 7 ? `${year}/${year + 1}` : `${year - 1}/${year}`;
}

export function getColorForSubject(subject?: string): string {
    if (!subject) return 'border-l-slate-400';
    const colors = [
        'border-l-blue-500',
        'border-l-green-500',
        'border-l-purple-500',
        'border-l-amber-500',
        'border-l-rose-500',
        'border-l-cyan-500',
        'border-l-indigo-500',
        'border-l-teal-500'
    ];
    let hash = 0;
    for (let i = 0; i < subject.length; i++) {
        hash = subject.charCodeAt(i) + ((hash << 5) - hash);
    }
    return colors[Math.abs(hash) % colors.length];
}

export function formatTime(time: string): string {
    if (!time) return '';
    const [h = '', m = ''] = time.split(':');
    return `${h.padStart(2, '0')}:${m.padStart(2, '0')}`;
}

export function formatTimeRange(start: string, end: string): string {
    return `${formatTime(start)} - ${formatTime(end)}`;
}

export function isUUID(str?: string | null): boolean {
    if (!str) return false;
    return /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(str);
}

export function resolveClassName(classNameLabel?: string | null, classId?: string | null): string {
    if (classNameLabel && classNameLabel.trim() !== '') {
        return classNameLabel.startsWith('Kelas') ? classNameLabel : `Kelas ${classNameLabel}`;
    }
    if (!classId || classId.trim() === '' || isUUID(classId)) {
        return 'Kelas (Tidak Ditemukan)';
    }
    return classId.startsWith('Kelas') ? classId : `Kelas ${classId}`;
}
