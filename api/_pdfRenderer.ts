import { readFile } from 'fs/promises';
import path from 'path';
import chromium from '@sparticuz/chromium';
import puppeteer, { type Browser, type LaunchOptions } from 'puppeteer-core';
import { ExportHttpError } from './_documentExport.js';
import {
  PAGE_MARGIN_MM,
  buildHeaderFooterTemplates,
  renderPrintHtml,
  type LessonPlanExportData,
} from '../src/lib/modulAjarExport';

const RENDER_TIMEOUT_MS = 25_000;
const MAX_CONCURRENT_RENDERS = 2;
const FONT_DIR = path.join(process.cwd(), 'node_modules', '@fontsource', 'tinos', 'files');

const LATIN_RANGE =
  'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD';
const LATIN_EXT_RANGE =
  'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF';

let activeRenders = 0;
let browserPromise: Promise<Browser> | null = null;
let fontCssPromise: Promise<string> | null = null;

/**
 * Serverless Chromium ships without Times New Roman. Tinos is metric-compatible,
 * so it is embedded under both names and the stored inline styles keep working.
 */
async function loadFontFaceCss(): Promise<string> {
  const faces: string[] = [];
  for (const subset of [
    { name: 'latin', range: LATIN_RANGE },
    { name: 'latin-ext', range: LATIN_EXT_RANGE },
  ]) {
    for (const weight of [400, 700]) {
      for (const style of ['normal', 'italic']) {
        try {
          const file = await readFile(path.join(FONT_DIR, `tinos-${subset.name}-${weight}-${style}.woff2`));
          const src = `url(data:font/woff2;base64,${file.toString('base64')}) format('woff2')`;
          for (const family of ['Times New Roman', 'Tinos']) {
            faces.push(
              `@font-face { font-family: '${family}'; font-style: ${style}; font-weight: ${weight}; src: ${src}; unicode-range: ${subset.range}; }`,
            );
          }
        } catch (error) {
          console.warn(`[document-export:pdf] font missing: ${subset.name}-${weight}-${style}`, error);
        }
      }
    }
  }
  return faces.join('\n');
}

async function launchOptions(): Promise<LaunchOptions> {
  const localExecutable = process.env.CHROME_EXECUTABLE_PATH?.trim();
  if (localExecutable) {
    return {
      executablePath: localExecutable,
      args: ['--no-sandbox', '--disable-gpu', '--font-render-hinting=none'],
      headless: true,
    };
  }
  if (process.platform !== 'linux') {
    throw new ExportHttpError(
      503,
      'RENDERER_UNAVAILABLE',
      'Mesin PDF tidak tersedia di lingkungan ini. Gunakan cetak browser.',
    );
  }
  chromium.setGraphicsMode = false;
  return {
    executablePath: await chromium.executablePath(),
    args: chromium.args,
    headless: true,
  };
}

async function getBrowser(): Promise<Browser> {
  if (browserPromise) {
    const existing = await browserPromise.catch(() => null);
    if (existing?.connected) return existing;
    browserPromise = null;
  }
  browserPromise = launchOptions().then((options) => puppeteer.launch(options));
  try {
    return await browserPromise;
  } catch (error) {
    browserPromise = null;
    if (error instanceof ExportHttpError) throw error;
    console.error('[document-export:pdf] Chromium failed to launch', error);
    throw new ExportHttpError(503, 'RENDERER_UNAVAILABLE', 'Mesin PDF gagal dijalankan. Coba lagi sebentar.');
  }
}

async function resetBrowser(): Promise<void> {
  const current = browserPromise;
  browserPromise = null;
  const browser = await current?.catch(() => null);
  await browser?.close().catch(() => undefined);
}

function withTimeout<T>(work: Promise<T>, onTimeout: () => void): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      onTimeout();
      reject(
        new ExportHttpError(504, 'TIMEOUT', 'Pembuatan PDF melebihi batas waktu. Coba lagi atau gunakan cetak browser.'),
      );
    }, RENDER_TIMEOUT_MS);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

const PDF_MAGIC_HEADER = '%PDF-';

function wrapGotenbergTemplate(fragment: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;}</style></head><body>${fragment}</body></html>`;
}

export interface GotenbergRenderParams {
  html: string;
  headerTemplate: string;
  footerTemplate: string;
  baseUrl: string;
  apiKey?: string;
  timeoutMs?: number;
}

/**
 * Renders HTML to PDF via a companion Gotenberg 8 instance (e.g. self-hosted on VPS).
 * Throws on invalid URL, HTTP errors, timeouts, or non-PDF payloads so callers can
 * transparently fall back to local Chromium.
 */
export async function renderViaGotenberg({
  html,
  headerTemplate,
  footerTemplate,
  baseUrl,
  apiKey,
  timeoutMs = RENDER_TIMEOUT_MS,
}: GotenbergRenderParams): Promise<Buffer> {
  const parsed = new URL(baseUrl);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Unsupported Gotenberg protocol: ${parsed.protocol}`);
  }
  const endpoint = `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}/forms/chromium/convert/html`;

  const marginInches = (PAGE_MARGIN_MM / 25.4).toFixed(4);
  const form = new FormData();
  form.append('files', new Blob([html], { type: 'text/html; charset=utf-8' }), 'index.html');
  form.append(
    'files',
    new Blob([wrapGotenbergTemplate(headerTemplate)], { type: 'text/html; charset=utf-8' }),
    'header.html',
  );
  form.append(
    'files',
    new Blob([wrapGotenbergTemplate(footerTemplate)], { type: 'text/html; charset=utf-8' }),
    'footer.html',
  );
  form.append('printBackground', 'true');
  form.append('preferCssPageSize', 'true');
  form.append('emulatedMediaType', 'print');
  form.append('marginTop', marginInches);
  form.append('marginBottom', marginInches);
  form.append('marginLeft', marginInches);
  form.append('marginRight', marginInches);

  const headers: Record<string, string> = {};
  const trimmedKey = apiKey?.trim();
  if (trimmedKey) {
    headers.Authorization = `Bearer ${trimmedKey}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: form,
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`Gotenberg returned HTTP ${response.status}`);
    }
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length < PDF_MAGIC_HEADER.length || buffer.subarray(0, 5).toString('ascii') !== PDF_MAGIC_HEADER) {
      throw new Error('Gotenberg response is not a valid PDF');
    }
    return buffer;
  } finally {
    clearTimeout(timer);
  }
}

export async function renderLessonPlanPdf(data: LessonPlanExportData): Promise<Buffer> {
  if (activeRenders >= MAX_CONCURRENT_RENDERS) {
    throw new ExportHttpError(503, 'RENDERER_BUSY', 'Layanan PDF sedang sibuk. Coba lagi beberapa detik lagi.', 5);
  }
  activeRenders += 1;
  let timedOut = false;

  try {
    fontCssPromise ??= loadFontFaceCss();
    const fontFaceCss = await fontCssPromise;
    const html = renderPrintHtml(data, { fontFaceCss });
    const { headerTemplate, footerTemplate } = buildHeaderFooterTemplates(data);

    const gotenbergUrl = process.env.GOTENBERG_URL?.trim();
    if (gotenbergUrl) {
      try {
        return await renderViaGotenberg({
          html,
          headerTemplate,
          footerTemplate,
          baseUrl: gotenbergUrl,
          apiKey: process.env.GOTENBERG_API_KEY,
        });
      } catch (error) {
        console.warn('[document-export:pdf] Gotenberg failed, falling back to local Chromium', error);
      }
    }

    const browser = await getBrowser();
    const page = await browser.newPage();
    const render = (async () => {
      try {
        await page.setRequestInterception(true);
        page.on('request', (request) => {
          const url = request.url();
          if (url.startsWith('data:') || url === 'about:blank') void request.continue();
          else void request.abort('blockedbyclient');
        });
        await page.setContent(html, { waitUntil: 'load', timeout: RENDER_TIMEOUT_MS });
        await page.evaluate('document.fonts.ready.then(() => true)');
        await page.emulateMediaType('print');
        const margin = `${PAGE_MARGIN_MM}mm`;
        const pdf = await page.pdf({
          printBackground: true,
          preferCSSPageSize: true,
          displayHeaderFooter: true,
          headerTemplate,
          footerTemplate,
          margin: { top: margin, right: margin, bottom: margin, left: margin },
          timeout: RENDER_TIMEOUT_MS,
        });
        return Buffer.from(pdf);
      } finally {
        await page.close().catch(() => undefined);
      }
    })();

    return await withTimeout(render, () => {
      timedOut = true;
    });
  } catch (error) {
    if (timedOut) await resetBrowser();
    if (error instanceof ExportHttpError) throw error;
    console.error('[document-export:pdf] render failed', error);
    throw new ExportHttpError(500, 'RENDER_FAILED', 'PDF gagal dibuat. Coba lagi atau gunakan cetak browser.');
  } finally {
    activeRenders -= 1;
  }
}
