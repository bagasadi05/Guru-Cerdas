import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  safeRdmCell,
  getRdmPredicate,
  buildRdmCompetencyDescription,
  exportGradesToRdmExcel,
} from '../../src/utils/rdmExcelExport';

const mockAddRow = vi.fn(() => ({
  eachCell: vi.fn((cb: (cell: Record<string, unknown>, colNumber: number) => void) => {
    for (let i = 1; i <= 9; i++) {
      cb({}, i);
    }
  }),
}));

const mockGetRow = vi.fn(() => ({
  values: [] as unknown[],
  height: 0,
  font: {},
  fill: {},
  alignment: {},
  getCell: mockGetCell,
  eachCell: vi.fn((cb: (cell: Record<string, unknown>, colNumber: number) => void) => {
    for (let i = 1; i <= 9; i++) {
      cb({}, i);
    }
  }),
}));

const mockGetCell = vi.fn(() => ({
  value: '',
  font: {},
  alignment: {},
  fill: {},
}));

const mockWriteBuffer = vi.fn(async () => new Uint8Array([1, 2, 3]).buffer);

vi.mock('../../src/utils/dynamicImports', () => ({
  getExcelJS: vi.fn(async () => ({
    Workbook: vi.fn(function () {
      return {
        creator: '',
        created: new Date(),
        addWorksheet: vi.fn(() => ({
          mergeCells: vi.fn(),
          getCell: mockGetCell,
          getRow: mockGetRow,
          addRow: mockAddRow,
          columns: [],
        })),
        xlsx: {
          writeBuffer: mockWriteBuffer,
        },
      };
    }),
  })),
}));

describe('rdmExcelExport', () => {
  const origCreateObjectURL = URL.createObjectURL;
  const origRevokeObjectURL = URL.revokeObjectURL;

  beforeEach(() => {
    vi.clearAllMocks();
    URL.createObjectURL = vi.fn(() => 'blob:mock-rdm');
    URL.revokeObjectURL = vi.fn();
  });

  afterEach(() => {
    URL.createObjectURL = origCreateObjectURL;
    URL.revokeObjectURL = origRevokeObjectURL;
  });

  describe('safeRdmCell', () => {
    it('neutralizes formula injection characters including whitespace-prefixed payloads', () => {
      expect(safeRdmCell('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
      expect(safeRdmCell('+cmd|"/c calc"!A0')).toBe("'+cmd|\"/c calc\"!A0");
      expect(safeRdmCell('-10')).toBe("'-10");
      expect(safeRdmCell('@admin')).toBe("'@admin");
      expect(safeRdmCell('   =HYPERLINK("http://evil")')).toBe('\'=HYPERLINK("http://evil")');
    });

    it('preserves normal Indonesian names and numeric strings', () => {
      expect(safeRdmCell('Ahmad Fauzi')).toBe('Ahmad Fauzi');
      expect(safeRdmCell('0123456789')).toBe('0123456789');
      expect(safeRdmCell(null)).toBe('');
    });
  });

  describe('getRdmPredicate', () => {
    it('maps scores to A/B/C/D predicates relative to KKTP/KKM', () => {
      // KKM 75 -> interval = floor(25/3) = 8 -> A >= 92, B >= 83, C >= 75, D < 75
      expect(getRdmPredicate(95, 75)).toBe('A');
      expect(getRdmPredicate(88, 75)).toBe('B');
      expect(getRdmPredicate(78, 75)).toBe('C');
      expect(getRdmPredicate(70, 75)).toBe('D');
      expect(getRdmPredicate(null, 75)).toBe('-');
    });
  });

  describe('buildRdmCompetencyDescription', () => {
    it('generates Indonesian competency narratives and strips semester tags from custom notes', () => {
      expect(buildRdmCompetencyDescription('Budi Santoso', 'Matematika', 96, 75)).toContain('sangat baik');
      expect(buildRdmCompetencyDescription('Siti Aminah', 'IPAS', 60, 75)).toContain('bimbingan');
      expect(
        buildRdmCompetencyDescription('Budi', 'IPAS', 85, 75, '[Semester 1] Aktif berdiskusi')
      ).toBe('Aktif berdiskusi');
    });
  });

  describe('exportGradesToRdmExcel', () => {
    it('builds RDM worksheet with sanitized cells, NISN text format, and triggers download', async () => {
      const clickSpy = vi.fn();
      const origCreateElement = document.createElement.bind(document);
      vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
        const el = origCreateElement(tagName);
        if (tagName === 'a') {
          el.click = clickSpy;
        }
        return el;
      });

      await exportGradesToRdmExcel(
        [
          {
            studentId: 's-1',
            studentName: '=EvilName',
            nisn: '0123456789',
            finalScore: 93,
          },
          {
            studentId: 's-2',
            studentName: 'Aisyah Putri',
            nisn: null,
            finalScore: null,
          },
        ],
        {
          className: 'Kelas 3A',
          subject: 'Matematika',
          assessmentName: 'PH 1',
          semesterLabel: 'Ganjil',
          academicYear: '2026/2027',
          kkm: 75,
        }
      );

      expect(mockAddRow).toHaveBeenCalledTimes(2);
      expect(mockAddRow).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          no: 1,
          nisn: '0123456789',
          name: "'=EvilName",
          finalScore: 93,
          predicate: 'A',
          status: 'Tuntas',
        })
      );
      expect(mockAddRow).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          no: 2,
          nisn: '',
          name: 'Aisyah Putri',
          finalScore: '',
          predicate: '-',
          status: 'Belum Dinilai',
        })
      );
      expect(mockWriteBuffer).toHaveBeenCalledTimes(1);
      expect(clickSpy).toHaveBeenCalledTimes(1);
    });
  });
});
