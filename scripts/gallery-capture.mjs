#!/usr/bin/env node
// Captures the Timeline row gallery: starts its Vite server on a free port, screenshots
// every case at each window width, and exits.
//
//   npm run gallery:capture -- [--out <dir>] [--case <substring>[,<substring>…]]
//                              [--widths 1440,960] [--height 900] [--scale 125] [--full]
//                              [--browser chromium|firefox]
//
// A width is the app window's: each case sits in the editor's own frame at that width.
// `--height` is the window's (default 900, the app's opening window; a window taller than
// wide stacks every map). `--scale` is the app's zoom, set as its zoom control sets it.
//
// The default browser is Playwright's Chromium headless shell: PLAYWRIGHT_CHROMIUM_EXECUTABLE,
// the one this Playwright version installs, or the newest in the Playwright cache.
// `--browser firefox` uses PLAYWRIGHT_FIREFOX_EXECUTABLE or the Firefox this Playwright version
// installs (`npx playwright-core install firefox`), and writes under `<out>/firefox/<width>`.
import console from 'node:console';
import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { createServer as createNetServer } from 'node:net';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath, URLSearchParams } from 'node:url';

import { chromium, firefox } from 'playwright-core';
import { createServer } from 'vite';

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const plannerRoot = join(repositoryRoot, 'apps/planner');

function parseArguments(argv) {
  const options = {
    out: join(plannerRoot, 'test-results/gallery'),
    widths: [1440, 960],
    height: 900,
    scale: 100,
    filter: '',
    full: false,
    browser: 'chromium',
  };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    const value = () => {
      const next = argv[index + 1];
      if (next === undefined) throw new Error(`${argument} needs a value`);
      index += 1;
      return next;
    };
    if (argument === '--out') options.out = resolve(value());
    else if (argument === '--case') options.filter = value();
    else if (argument === '--widths')
      options.widths = value()
        .split(',')
        .map((width) => Number(width.trim()))
        .filter((width) => Number.isInteger(width) && width > 0);
    else if (argument === '--height') options.height = Number(value());
    else if (argument === '--scale') options.scale = Number(value());
    else if (argument === '--full') options.full = true;
    else if (argument === '--browser') options.browser = value();
    else throw new Error(`Unknown argument ${argument}`);
  }
  if (options.widths.length === 0) throw new Error('--widths names no width');
  if (!Number.isInteger(options.height) || options.height <= 0)
    throw new Error('--height must be a positive whole number');
  if (!(options.scale > 0)) throw new Error('--scale must be a positive percentage');
  if (options.browser !== 'chromium' && options.browser !== 'firefox')
    throw new Error(`--browser must be chromium or firefox, not ${options.browser}`);
  return options;
}

function freePort() {
  return new Promise((resolvePort, reject) => {
    const server = createNetServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolvePort(port));
    });
  });
}

function chromiumExecutable() {
  const explicit = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
  if (explicit !== undefined && explicit !== '') return explicit;
  const bundled = chromium.executablePath();
  if (existsSync(bundled)) return bundled;
  const cache = process.env.PLAYWRIGHT_BROWSERS_PATH ?? join(homedir(), '.cache/ms-playwright');
  const shells = existsSync(cache)
    ? readdirSync(cache)
        .filter((name) => name.startsWith('chromium_headless_shell-'))
        .sort((left, right) => Number(right.split('-')[1]) - Number(left.split('-')[1]))
        .map((name) => join(cache, name, 'chrome-headless-shell-linux64/chrome-headless-shell'))
        .filter((path) => existsSync(path))
    : [];
  if (shells[0] !== undefined) return shells[0];
  throw new Error(
    'No Chromium found: run `npx playwright-core install chromium-headless-shell` or set PLAYWRIGHT_CHROMIUM_EXECUTABLE.',
  );
}

const options = parseArguments(process.argv.slice(2));
process.env.VITE_CONFIG_NATIVE_IGNORE_WARNING ??= 'true';
const port = await freePort();
const server = await createServer({
  configFile: join(plannerRoot, 'vite.gallery.config.ts'),
  server: { port, strictPort: true, hmr: false },
  logLevel: 'warn',
});
let browser;
let failed = false;
try {
  await server.listen();
  browser =
    options.browser === 'firefox'
      ? await firefox.launch({
          executablePath: process.env.PLAYWRIGHT_FIREFOX_EXECUTABLE || undefined,
        })
      : await chromium.launch({ executablePath: chromiumExecutable() });
  const search = new URLSearchParams();
  if (options.filter !== '') search.set('case', options.filter);
  if (options.scale !== 100) search.set('scale', String(options.scale));
  const query = search.size === 0 ? '' : `?${search}`;
  const url = `http://127.0.0.1:${port}/${query}`;
  for (const width of options.widths) {
    const folder = options.scale === 100 ? String(width) : `${width}-${options.scale}`;
    const directory =
      options.browser === 'firefox'
        ? join(options.out, 'firefox', folder)
        : join(options.out, folder);
    rmSync(directory, { force: true, recursive: true });
    mkdirSync(directory, { recursive: true });
    const page = await browser.newPage({ viewport: { width, height: options.height } });
    page.on('pageerror', (error) => {
      failed = true;
      console.error(`[${width}] page error: ${error.message}`);
    });
    page.on('console', (message) => {
      if (message.type() === 'error') console.error(`[${width}] console: ${message.text()}`);
    });
    await page.goto(url, { waitUntil: 'load', timeout: 300_000 });
    await page.waitForSelector('body[data-gallery-ready="true"]', { timeout: 300_000 });
    await page.waitForLoadState('networkidle');
    await page.evaluate(() =>
      Promise.all(
        [...globalThis.document.images].map((image) =>
          image.complete ? undefined : new Promise((done) => image.addEventListener('load', done)),
        ),
      ),
    );
    const cases = await page.$$eval('[data-gallery-case]', (sections) =>
      sections.map((section) => ({
        id: section.getAttribute('data-gallery-case'),
        error: section.querySelector('[data-gallery-error]')?.textContent ?? null,
      })),
    );
    if (cases.length === 0) {
      failed = true;
      console.error(`No gallery case matches ${options.filter}`);
    }
    // Room below the last case, so it too scrolls to the top of the window.
    await page.evaluate(() => {
      globalThis.document.body.style.paddingBottom = '100vh';
    });
    for (const { id, error } of cases) {
      if (error !== null) {
        failed = true;
        console.error(`[${width}] ${id} failed: ${error.split('\n')[0]}`);
      }
      // The case's box, grown to take in a picker it opened past its edge; at the top of the
      // window, so the picker opens downward as it does in the app.
      const clip = await page.$eval(`[data-gallery-case="${id}"]`, async (section) => {
        section.scrollIntoView({ block: 'start' });
        await new Promise((done) =>
          globalThis.requestAnimationFrame(() => globalThis.requestAnimationFrame(done)),
        );
        const box = section.getBoundingClientRect();
        const edges = { left: box.left, top: box.top, right: box.right, bottom: box.bottom };
        for (const trigger of section.querySelectorAll('[aria-expanded="true"][aria-controls]')) {
          const opened = globalThis.document
            .getElementById(trigger.getAttribute('aria-controls'))
            ?.getBoundingClientRect();
          if (opened === undefined) continue;
          edges.top = Math.min(edges.top, opened.top);
          edges.left = Math.min(edges.left, opened.left);
          edges.right = Math.max(edges.right, opened.right);
          edges.bottom = Math.max(edges.bottom, opened.bottom);
        }
        return {
          x: edges.left + globalThis.scrollX,
          y: edges.top + globalThis.scrollY,
          width: edges.right - edges.left,
          height: edges.bottom - edges.top,
        };
      });
      await page.screenshot({
        path: join(directory, `${id}.png`),
        clip,
        fullPage: true,
        animations: 'disabled',
      });
    }
    await page.evaluate(() => {
      globalThis.document.body.style.paddingBottom = '';
    });
    if (options.full)
      await page.screenshot({ path: join(directory, 'gallery.png'), fullPage: true });
    await page.close();
    console.log(`${width}: ${cases.length} case(s) in ${directory}`);
  }
} finally {
  await browser?.close();
  await server.close();
}
process.exitCode = failed ? 1 : 0;
