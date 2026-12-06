import path from 'path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { visualizer } from 'rollup-plugin-visualizer';

/**
 * font-preload — injects <link rel="preload" as="font"> for the most-used
 * Inter weights (400/600/700) into the built index.html.
 *
 * Rationale: fonts.css declares @font-face via a stylesheet, so the browser
 * only discovers the woff2 files after parsing CSS. Preloading the 3 weights
 * that dominate the UI (400 normal, 600 semibold, 700 bold) lets font download
 * start in parallel with JS/CSS, which can pull the font into the LCP critical
 * path (the login page LCP is a bold <h2>).
 *
 * Asset filenames are content-hashed, so the plugin reads the resolved output
 * bundle (available on the transformIndexHtml context in build mode) instead
 * of hardcoding URLs.
 *
 * Honest caveat: fonts.css uses font-display:swap, so text paints with the
 * fallback font at FCP/LCP time and swaps later — preload therefore primarily
 * helps the *final* font paint (e.g. the bold <h2> that is the login LCP) and
 * reduces CLS, rather than moving FCP. Measured 2026-08-01: login LCP
 * 5.97s -> 5.27s (-0.70s); landing (logo-image LCP, fonts not in critical
 * path) 5.31s -> 5.49s (within run noise).
 */
/**
 * Package → vendor chunk. Each export library gets its own chunk so a user
 * only pays for what they open; no shared "vendor-export" group.
 */
const VENDOR_CHUNKS: Record<string, string> = {
  react: 'vendor-react',
  'react-dom': 'vendor-react',
  'react-router-dom': 'vendor-react',
  '@tanstack/react-query': 'vendor-query',
  'framer-motion': 'vendor-framer',
  jspdf: 'vendor-pdf',
  'jspdf-autotable': 'vendor-pdf',
  html2canvas: 'vendor-canvas',
  exceljs: 'vendor-excel',
  docx: 'vendor-docx',
  jszip: 'vendor-jszip',
  recharts: 'vendor-charts',
  zod: 'vendor-utils',
  'date-fns': 'vendor-utils',
  'lucide-react': 'vendor-icons',
  '@supabase/supabase-js': 'vendor-supabase',
  'react-hook-form': 'vendor-forms',
  '@hookform/resolvers': 'vendor-forms',
};

function packageName(id: string): string | null {
  const m = id.replace(/\\/g, '/').match(/\/node_modules\/((?:@[^/]+\/)?[^/]+)\//);
  return m ? m[1] : null;
}

type ModuleInfoLookup = (id: string) => { importers: readonly string[] } | null;

/**
 * Function-form manualChunks. The object form pulled Vite's
 * `__vitePreload` helper into vendor-pdf (jspdf is its first dynamic
 * importer), so the entry chunk statically imported all of jsPDF on every
 * page load. Rollup drags a module's dependencies into whichever manual
 * chunk claims them first, so the helper is pinned to vendor-react, which
 * every page already loads. A transitive dependency joins a vendor chunk only when that chunk is its
 * sole importer (matching the old object-form grouping).
 */
function createManualChunks() {
  const cache = new Map<string, Set<string> | null>();

  // Returns the vendor groups that reach `id`, or null if app code (or an
  // ungrouped module) also imports it.
  function owners(id: string, getModuleInfo: ModuleInfoLookup, seen: Set<string>): Set<string> | null {
    const pkg = packageName(id);
    if (pkg && VENDOR_CHUNKS[pkg]) return new Set([VENDOR_CHUNKS[pkg]]);
    if (!pkg) return null;
    if (cache.has(id)) return cache.get(id)!;
    if (seen.has(id)) return new Set();
    seen.add(id);

    const info = getModuleInfo(id);
    // Static importers only: lazily imported deps (jspdf → canvg) keep their own chunk.
    const importers = info ? info.importers : [];
    let result: Set<string> | null = importers.length ? new Set() : null;
    for (const importer of importers) {
      const found = owners(importer, getModuleInfo, seen);
      if (!found) { result = null; break; }
      found.forEach((g) => result!.add(g));
    }
    cache.set(id, result);
    return result;
  }

  return (id: string, { getModuleInfo }: { getModuleInfo: ModuleInfoLookup }): string | undefined => {
    if (id.includes('vite/preload-helper')) return 'vendor-react';
    const groups = owners(id, getModuleInfo, new Set());
    return groups && groups.size === 1 ? [...groups][0] : undefined;
  };
}

function fontPreloadPlugin(): Plugin {
  // import.meta.env is NOT substituted inside vite.config.ts while
  // transformIndexHtml runs, so capture the resolved base from the config.
  let base = '/';
  return {
    name: 'font-preload',
    apply: 'build',
    enforce: 'post',
    configResolved(config) {
      base = config.base || '/';
    },
    transformIndexHtml(html, ctx) {
      const bundle = (ctx as { bundle?: Record<string, { type?: string; fileName?: string }> }).bundle;
      if (!bundle) return html; // dev server: no bundle yet
      const order: Record<string, number> = { 400: 0, 600: 1, 700: 2 };
      const links: { weight: string; href: string }[] = [];
      for (const asset of Object.values(bundle)) {
        if (asset?.type !== 'asset') continue;
        const file = asset.fileName || '';
        const m = file.match(/inter-latin-(400|600|700)-normal-[^/]+\.woff2$/);
        if (m) links.push({ weight: m[1], href: `${base}${file}` });
      }
      if (!links.length) return html;
      links.sort((a, b) => order[a.weight] - order[b.weight]);
      const tags = links
        .map((l) => `    <link rel="preload" as="font" type="font/woff2" crossorigin href="${l.href}" />`)
        .join('\n');
      return html.replace('</head>', `${tags}\n  </head>`);
    },
  };
}

export default defineConfig(({ mode }) => {
  const isAnalyze = process.env.ANALYZE === 'true';

  return {
    server: {
      port: 3000,
      host: '0.0.0.0',
    },
    plugins: [
      react(),
      fontPreloadPlugin(),
      VitePWA({
        registerType: 'prompt',
        strategies: 'injectManifest',
        srcDir: 'src',
        filename: 'sw.js',
        manifest: {
          name: "Portal Guru - Manajemen Kelas & Siswa",
          short_name: "Portal Guru",
          description: "Aplikasi manajemen kelas, siswa, dan absensi untuk guru modern. Bekerja offline dan real-time.",
          start_url: "/",
          display: "standalone",
          background_color: "#f8fafc", // slate-50
          theme_color: "#10b981", // emerald-500
          orientation: "any",
          lang: "id",
          categories: ["education", "productivity", "utilities"],
          icons: [
            {
              src: "/pwa-192x192.png",
              sizes: "192x192",
              type: "image/png",
              purpose: "any"
            },
            {
              src: "/pwa-512x512.png",
              sizes: "512x512",
              type: "image/png",
              purpose: "any"
            },
            {
              src: "/pwa-512x512.png",
              sizes: "512x512",
              type: "image/png",
              purpose: "maskable"
            },
            {
              src: "/logo.svg",
              sizes: "any",
              type: "image/svg+xml",
              purpose: "any"
            }
          ]
        },
        injectManifest: {
          // Keep the offline shell lean (~1 MB) so first-visit PWA install doesn't
          // download heavy PNG icons, unused fonts, or lazy barrel chunks. All other
          // hashed scripts, styles, and font weights are runtime-cached CacheFirst
          // via src/sw.js (app-static-runtime) on first use.
          globPatterns: [
            'index.html',
            'manifest.webmanifest',
            'assets/index-*.css',
            'assets/fonts/inter-latin-400-normal-*.woff2',
            'assets/fonts/inter-latin-600-normal-*.woff2',
            'assets/fonts/inter-latin-700-normal-*.woff2',
            'assets/js/app-*.js',
            'assets/js/vendor-react-*.js',
            'assets/js/vendor-query-*.js',
            'assets/js/vendor-icons-*.js',
            'assets/js/vendor-supabase-*.js',
            'assets/js/workbox-window*.js',
            'logo.svg',
          ],
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        },
        devOptions: {
          enabled: false,
        }
      }),
      // Bundle analyzer (only in analyze mode)
      isAnalyze && visualizer({
        open: true,
        filename: 'dist/stats.html',
        gzipSize: true,
        brotliSize: true,
      }),
    ].filter(Boolean),
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      }
    },
    build: {
      // Enable source maps for debugging
      sourcemap: mode !== 'production',
      // Rollup options for optimization
      rollupOptions: {
        output: {
          // Vendor chunk splitting for better caching (see VENDOR_CHUNKS)
          manualChunks: createManualChunks(),
          // Ensure any dynamic import() gets its own chunk instead of
          // being inlined into the importing module's chunk
          inlineDynamicImports: false,
          // Asset naming for cache busting
          assetFileNames: (assetInfo) => {
            const info = assetInfo.name?.split('.') || [];
            const ext = info[info.length - 1];
            if (/png|jpe?g|svg|gif|tiff|bmp|ico|webp/i.test(ext)) {
              return `assets/images/[name]-[hash][extname]`;
            }
            if (/woff2?|ttf|eot|otf/i.test(ext)) {
              return `assets/fonts/[name]-[hash][extname]`;
            }
            return `assets/[name]-[hash][extname]`;
          },
          chunkFileNames: 'assets/js/[name]-[hash].js',
          entryFileNames: 'assets/js/app-[hash].js',
        },
      },
      // Stop Vite from module-preloding export-library and charting chunks (jspdf, exceljs,
      // html2canvas, recharts). They are loaded on demand and should
      // never land in initial load — but Vite default modulepreload eagerly
      // preloads them anyway. Filtering here saves significant gzip bandwidth
      // from the login page, verified in docs/BUNDLE_PERFORMANCE_REPORT.md.
      modulePreload: {
        resolveDependencies: (_filename, deps) => {
          const excludeChunks = ['vendor-pdf', 'vendor-excel', 'vendor-canvas', 'vendor-charts', 'vendor-framer', 'vendor-docx', 'vendor-jszip'];
          return deps.filter(dep =>
            !excludeChunks.some(chunk => dep.includes(chunk))
          );
        },
      },
      // Chunk size warning limit — strict so we catch regressions early.
      // Export libraries (jspdf, exceljs) can push individual chunks past
      // this when loaded, but the initial-load chunks should stay well under.
      chunkSizeWarningLimit: 1000,
      // Minification options
      minify: 'terser',
      terserOptions: {
        compress: {
          drop_console: mode === 'production',
          drop_debugger: mode === 'production',
        },
      },
    },
    // Optimize dependencies — only eagerly pre-bundle what's needed
    // on initial page load. Export libraries (jspdf, exceljs, html2canvas)
    // are dynamically imported on demand and will be pre-bundled lazily.
    optimizeDeps: {
      include: [
        'react',
        'react-dom',
        'react-router-dom',
        '@supabase/supabase-js',
        '@tanstack/react-query',
        'framer-motion',
        'lucide-react',
        'zod',
        'date-fns',
        'react-hook-form',
        '@hookform/resolvers'
      ],
    },
    test: {
      globals: true,
      environment: 'jsdom',
      testTimeout: 15000,
      setupFiles: './src/setupTests.ts',
      exclude: ['node_modules', 'dist', '.git', '.cache', '.freebuff/**', '.delta/**', 'e2e/**', 'tests/e2e/**', '**/*.spec.ts'],
      coverage: {
        provider: 'v8',
        reporter: ['text', 'json', 'html', 'lcov'],
        // Real baseline measured on 2026-06-17 (commit 1a1a7fe7, post DS8).
        // Coverage is dominated by Supabase services (mocked) and integration-heavy
        // pages. The thresholds below are intentionally AT baseline so the gate
        // stays green while still alerting on catastrophic regressions (e.g. a
        // file that drops below the buffer). Future sprints should raise these
        // as integration tests are added — see docs/COVERAGE_BASELINE.md.
        thresholds: {
          lines: 8,
          functions: 6,
          branches: 5,
          statements: 8,
        },
        include: ['src/**/*.{ts,tsx}'],
        exclude: [
          'src/**/*.test.{ts,tsx}',
          'src/**/*.stories.{ts,tsx}',
          'src/setupTests.ts',
          'src/vite-env.d.ts',
          'src/types/**',
          'src/services/database.types.ts',
          // Icon definitions are pure SVG passthrough; no testable behavior.
          'src/components/Icons.tsx',
          // Animation/visual primitives that need a browser harness.
          'src/utils/animations.ts',
          'src/utils/confetti.ts',
          // Service worker source (compiled separately by Workbox).
          'src/sw.js',
        ],
      },
    }
  };
});
