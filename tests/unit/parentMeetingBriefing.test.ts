import { describe, it, expect } from 'vitest';
import { buildParentMeetingBriefing } from '../../src/components/pages/student-detail/child-development/utils/parentMeetingBriefing';
import { computeSubjectAverages, averageScore, attendanceRate } from '../../src/services/childDevelopmentStats';
import type { ChildDevelopmentData } from '../../src/services/childDevelopmentAnalysis';

describe('buildParentMeetingBriefing', () => {
    it('formats ALL-CAPS name to Title Case and generates polite, live-consistent briefing for strong students', () => {
        const studentData: ChildDevelopmentData = {
            student: {
                id: 'stu-1',
                name: 'AIYRA AZZAHWA ANANTA PUTRI',
                class: '6A',
                birthDate: '2014-05-10',
                parentName: 'Budi Santoso',
                parentPhone: '081234567890',
            },
            academicRecords: [
                { subject: 'Matematika', score: 98 },
                { subject: 'IPA', score: 96 },
                { subject: 'Bahasa Indonesia', score: 94 },
            ],
            attendanceRecords: [
                ...Array.from({ length: 100 }, (_, i) => ({ status: 'Hadir', date: `2026-08-${String((i % 28) + 1).padStart(2, '0')}` })),
                { status: 'Sakit', date: '2026-09-01' },
                { status: 'Izin', date: '2026-09-02' },
                { status: 'Izin', date: '2026-09-03' },
            ],
            violations: [],
            quizPoints: [{ activity: 'Kuis Matematika', points: 10, date: '2026-09-10' }],
            kkm: 75,
            semesterLabel: '2026/2027 - Semester 1',
            achievements: [{ title: 'Juara 1 Olimpiade Matematika', rank: 'Juara 1', level: 'Kabupaten' }],
            extracurriculars: [{ name: 'Pramuka', grade: 'A' }],
        };

        const subjectAverages = computeSubjectAverages(studentData.academicRecords);
        const overallAverage = averageScore(studentData.academicRecords);
        const attRate = attendanceRate(studentData.attendanceRecords);

        const briefing = buildParentMeetingBriefing({
            studentData,
            subjectAverages,
            overallAverage,
            attendanceRate: attRate,
            kkm: 75,
            semesterLabel: '2026/2027 - Semester 1',
        });

        expect(briefing.displayName).toBe('Aiyra Azzahwa Ananta Putri');
        expect(briefing.overallAverage).toBe(96);
        expect(briefing.attendance.rate).toBe(97);
        expect(briefing.belowKkmCount).toBe(0);
        expect(briefing.hasParentPhone).toBe(true);
        expect(briefing.topSubjects[0]).toEqual({ subject: 'Matematika', average: 98 });

        const combinedText = [
            ...briefing.talkingPoints.apresiasi,
            ...briefing.talkingPoints.perluPerhatian,
            ...briefing.talkingPoints.saranRumah,
            briefing.shareableText,
        ].join(' ');

        // Consistent live numbers & polite homeroom-teacher tone
        expect(combinedText).toContain('96');
        expect(combinedText).toContain('97%');
        expect(combinedText).toContain('Bapak/Ibu');
        expect(combinedText).toContain('Olimpiade Matematika');
        expect(combinedText.toLowerCase()).not.toContain('ya bun');
        expect(combinedText.toLowerCase()).not.toContain('origami');
        expect(combinedText.toLowerCase()).not.toContain('lego');
    });

    it('highlights below-KKM subjects, violations, and alpha absences clearly', () => {
        const studentData: ChildDevelopmentData = {
            student: {
                id: 'stu-2',
                name: 'Rafi Pratama',
                class: '5B',
                parentPhone: null,
            },
            academicRecords: [
                { subject: 'Matematika', score: 62 },
                { subject: 'Bahasa Arab', score: 68 },
                { subject: 'PJOK', score: 88 },
            ],
            attendanceRecords: [
                { status: 'Hadir', date: '2026-09-01' },
                { status: 'Hadir', date: '2026-09-02' },
                { status: 'Alpha', date: '2026-09-03' },
                { status: 'Alpha', date: '2026-09-04' },
            ],
            violations: [
                { description: 'Terlambat masuk kelas', points: 10, date: '2026-09-05' },
            ],
            quizPoints: [],
            kkm: 75,
        };

        const subjectAverages = computeSubjectAverages(studentData.academicRecords);
        const briefing = buildParentMeetingBriefing({
            studentData,
            subjectAverages,
            overallAverage: averageScore(studentData.academicRecords),
            attendanceRate: attendanceRate(studentData.attendanceRecords),
            kkm: 75,
        });

        expect(briefing.belowKkmCount).toBe(2);
        expect(briefing.focusSubjects.map((s) => s.subject)).toEqual(['Matematika', 'Bahasa Arab']);
        expect(briefing.hasParentPhone).toBe(false);
        expect(briefing.talkingPoints.perluPerhatian.join(' ')).toContain('Matematika (62)');
        expect(briefing.talkingPoints.perluPerhatian.join(' ')).toContain('Terlambat masuk kelas');
        expect(briefing.talkingPoints.perluPerhatian.join(' ')).toContain('2 hari ketidakhadiran tanpa keterangan');
        expect(briefing.talkingPoints.saranRumah.join(' ')).toContain('Matematika');
    });

    it('handles students with no academic records gracefully without contradictory zeroes', () => {
        const studentData: ChildDevelopmentData = {
            student: { id: 'stu-3', name: 'Siti Aminah', class: '1A' },
            academicRecords: [],
            attendanceRecords: [{ status: 'Hadir', date: '2026-09-01' }],
            violations: [],
            quizPoints: [],
        };

        const briefing = buildParentMeetingBriefing({
            studentData,
            subjectAverages: [],
            overallAverage: 0,
            attendanceRate: 100,
        });

        expect(briefing.hasAcademicData).toBe(false);
        expect(briefing.academicPredicate).toBe('Belum Ada Nilai');
        expect(briefing.studentAge).toBeNull();
        expect(briefing.shareableText).toContain('Masih dalam proses pengumpulan');
    });
});
