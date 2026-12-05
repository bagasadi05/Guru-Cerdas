import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LessonPlanExportData } from '../../src/lib/modulAjarExport';

const mockPagePdf = vi.fn<() => Promise<Uint8Array>>();
const mockPageClose = vi.fn<() => Promise<void>>();
const mockNewPage = vi.fn();
const mockBrowserClose = vi.fn<() => Promise<void>>();
const mockLaunch = vi.fn();

vi.mock('@sparticuz/chromium', () => ({
  default: {
    setGraphicsMode: false,
    executablePath: vi.fn(async () => '/usr/bin/chromium'),
    args: ['--no-sandbox'],
  },
}));

vi.mock('puppeteer-core', () => ({
  default: {
    launch: (...args: unknown[]) => mockLaunch(...args),
  },
}));

import { renderLessonPlanPdf, renderViaGotenberg } from '../../api/_pdfRenderer';

const SAMPLE_PDF = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF');
const FALLBACK_PDF = Buffer.from('%PDF-1.7\n%fallback-chromium\n%%EOF');

const SAMPLE_DATA: LessonPlanExportData = {
  lessonPlanId: '7d1b8c1e-0000-4000-8000-000000000001',
  identity: {
    documentType: 'Modul Ajar',
    mataPelajaran: 'IPAS',
    topik: 'Siklus Air',
    kelas: '4',
    fase: 'B',
    satuanPendidikan: 'MI Al-Falah',
    tahunAjaran: '2026/2027',
    semester: 'Ganjil',
    guru: 'Ibu Siti',
  },
  paperSize: 'A4',
  variant: 'guru',
  body: [
    {
      type: 'element',
      tag: 'p',
      style: {},
      classes: [],
      children: [{ type: 'text', text: 'Tujuan pembelajaran siklus air.' }],
    },
  ],
};

function setupMockChromium(): void {
  mockPagePdf.mockResolvedValue(new Uint8Array(FALLBACK_PDF));
  mockPageClose.mockResolvedValue(undefined);
  mockBrowserClose.mockResolvedValue(undefined);
  mockNewPage.mockResolvedValue({
    setRequestInterception: vi.fn(async () => undefined),
    on: vi.fn(),
    setContent: vi.fn(async () => undefined),
    evaluate: vi.fn(async () => true),
    emulateMediaType: vi.fn(async () => undefined),
    pdf: mockPagePdf,
    close: mockPageClose,
  });
  mockLaunch.mockResolvedValue({
    connected: true,
    newPage: mockNewPage,
    close: mockBrowserClose,
  });
}

describe('renderViaGotenberg', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('posts multipart HTML + header + footer with Bearer auth and returns PDF buffer', async () => {
    let capturedUrl = '';
    let capturedInit: RequestInit | undefined;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      capturedUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      capturedInit = init;
      return new Response(new Uint8Array(SAMPLE_PDF), {
        status: 200,
        headers: { 'Content-Type': 'application/pdf' },
      });
    });

    const result = await renderViaGotenberg({
      html: '<!doctype html><html><body><h1>Modul</h1></body></html>',
      headerTemplate: '<div>Header</div>',
      footerTemplate: '<div>Footer</div>',
      baseUrl: 'https://pdf.example.com///',
      apiKey: 'secret-token-123',
    });

    expect(result.equals(SAMPLE_PDF)).toBe(true);
    expect(capturedUrl).toBe('https://pdf.example.com/forms/chromium/convert/html');
    expect(capturedInit?.method).toBe('POST');
    expect(capturedInit?.headers).toEqual({ Authorization: 'Bearer secret-token-123' });

    const body = capturedInit?.body;
    expect(body).toBeInstanceOf(FormData);
    const formData = body as FormData;
    expect(formData.get('printBackground')).toBe('true');
    expect(formData.get('preferCssPageSize')).toBe('true');
    expect(formData.get('emulatedMediaType')).toBe('print');
    expect(formData.get('marginTop')).toBe('0.7874');

    const files = formData.getAll('files');
    expect(files).toHaveLength(3);
    const names = files.map((entry) => (entry instanceof File ? entry.name : ''));
    expect(names).toEqual(['index.html', 'header.html', 'footer.html']);
  });

  it('rejects unsupported URL protocols', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    await expect(
      renderViaGotenberg({
        html: '<p>x</p>',
        headerTemplate: '',
        footerTemplate: '',
        baseUrl: 'file:///etc/passwd',
      }),
    ).rejects.toThrow('Unsupported Gotenberg protocol');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('throws on non-2xx HTTP status', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('Unauthorized', { status: 401 }));

    await expect(
      renderViaGotenberg({
        html: '<p>x</p>',
        headerTemplate: '',
        footerTemplate: '',
        baseUrl: 'https://pdf.example.com',
      }),
    ).rejects.toThrow('Gotenberg returned HTTP 401');
  });

  it('throws when response body is not a valid PDF', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response('<html>Not a PDF</html>', { status: 200, headers: { 'Content-Type': 'text/html' } }),
    );

    await expect(
      renderViaGotenberg({
        html: '<p>x</p>',
        headerTemplate: '',
        footerTemplate: '',
        baseUrl: 'https://pdf.example.com',
      }),
    ).rejects.toThrow('not a valid PDF');
  });
});

describe('renderLessonPlanPdf with GOTENBERG_URL', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setupMockChromium();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('uses Gotenberg fast-path without launching local Chromium when GOTENBERG_URL succeeds', async () => {
    vi.stubEnv('GOTENBERG_URL', 'https://pdf.example.com');
    vi.stubEnv('GOTENBERG_API_KEY', 'test-key');

    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(new Uint8Array(SAMPLE_PDF), {
        status: 200,
        headers: { 'Content-Type': 'application/pdf' },
      }),
    );

    const pdf = await renderLessonPlanPdf(SAMPLE_DATA);

    expect(pdf.equals(SAMPLE_PDF)).toBe(true);
    expect(mockLaunch).not.toHaveBeenCalled();
  });

  it('falls back to local Chromium automatically when Gotenberg fails', async () => {
    vi.stubEnv('GOTENBERG_URL', 'https://pdf.example.com');
    vi.stubEnv('GOTENBERG_API_KEY', 'test-key');
    vi.stubEnv('CHROME_EXECUTABLE_PATH', '/usr/bin/chromium');

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('Service Unavailable', { status: 503 }));

    const pdf = await renderLessonPlanPdf(SAMPLE_DATA);

    expect(pdf.equals(FALLBACK_PDF)).toBe(true);
    expect(mockLaunch).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledWith(
      '[document-export:pdf] Gotenberg failed, falling back to local Chromium',
      expect.any(Error),
    );
  });
});
