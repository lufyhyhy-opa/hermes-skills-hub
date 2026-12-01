#!/usr/bin/env node
/**
 * shots-audit.mjs — Playwright multi-viewport capture + DOM health audit + SHA-256 manifest
 * Adapted from DeadInternetStudios/100x-engineer-skill (MIT) for Hermes Agent.
 *
 * Usage:
 *   node shots-audit.mjs <url> [--out .100x/shots] [--stress]
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const DEFAULT_VIEWPORTS = [
  { name: 'desktop-1440', width: 1440, height: 900 },
  { name: 'desktop-1280', width: 1280, height: 800 },
  { name: 'tablet-768', width: 768, height: 1024 },
  { name: 'mobile-390', width: 390, height: 844 },
  { name: 'mobile-375', width: 375, height: 667 },
];

const STRESS_EXTRA = [
  { name: 'mobile-320', width: 320, height: 568 },
  { name: 'desktop-1920', width: 1920, height: 1080 },
];

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.length === 0) {
    console.log('Usage: node shots-audit.mjs <url> [--out .100x/shots] [--stress]');
    process.exit(args.includes('--help') ? 0 : 1);
  }

  const url = args.find((a) => !a.startsWith('--'));
  const outIdx = args.indexOf('--out');
  const outDir = path.resolve(outIdx !== -1 && args[outIdx + 1] ? args[outIdx + 1] : '.100x/shots');
  const stress = args.includes('--stress');
  const viewports = stress ? [...DEFAULT_VIEWPORTS, ...STRESS_EXTRA] : DEFAULT_VIEWPORTS;

  let playwright;
  try {
    playwright = await import('playwright');
  } catch {
    console.error('Playwright is not installed in this environment. Install with: npm i -D playwright && npx playwright install chromium');
    process.exit(2);
  }

  fs.mkdirSync(outDir, { recursive: true });
  const browser = await playwright.chromium.launch();
  const results = [];

  try {
    for (const vp of viewports) {
      const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      const page = await context.newPage();
      const consoleErrors = [];
      const pageErrors = [];
      const httpErrors = [];

      page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
      page.on('pageerror', (err) => pageErrors.push(String(err)));
      page.on('response', (res) => { if (res.status() >= 400) httpErrors.push(`${res.status()} ${res.url()}`); });

      await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 });
      await page.waitForTimeout(300);

      const domAudit = await page.evaluate(() => {
        const overflow = document.documentElement.scrollWidth > window.innerWidth + 1;
        const brokenImages = Array.from(document.querySelectorAll('img'))
          .filter((img) => img.complete && img.naturalWidth === 0)
          .map((img) => img.src);
        const smallTapTargets = window.innerWidth <= 768
          ? Array.from(document.querySelectorAll('button, a[href], input[type=submit]'))
              .filter((el) => {
                const r = el.getBoundingClientRect();
                return r.width > 0 && r.height > 0 && (r.width < 44 || r.height < 44);
              })
              .slice(0, 10)
              .map((el) => (el.textContent || el.tagName).trim().slice(0, 30))
          : [];
        return { overflow, brokenImages, smallTapTargets };
      });

      const filename = `${vp.name}.png`;
      const filePath = path.join(outDir, filename);
      await page.screenshot({ path: filePath, fullPage: true });
      const buf = fs.readFileSync(filePath);
      const sha256 = crypto.createHash('sha256').update(buf).digest('hex');

      const passed =
        consoleErrors.length === 0 &&
        pageErrors.length === 0 &&
        httpErrors.length === 0 &&
        !domAudit.overflow &&
        domAudit.brokenImages.length === 0 &&
        buf.length >= 512;

      results.push({
        name: vp.name,
        file: filename,
        width: vp.width,
        height: vp.height,
        bytes: buf.length,
        sha256,
        checks: {
          consoleErrors,
          pageErrors,
          httpErrors,
          horizontalOverflow: domAudit.overflow,
          brokenImages: domAudit.brokenImages,
          smallTapTargets: domAudit.smallTapTargets,
          passed,
        },
      });
      await context.close();
    }
  } finally {
    await browser.close();
  }

  const manifest = { generated_at: new Date().toISOString(), url, viewports: results };
  const manifestPath = path.join(outDir, 'manifest.json');
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  const allPassed = results.every((r) => r.checks.passed);
  console.log(JSON.stringify({ status: allPassed ? 'PASSED' : 'FAILED', manifestPath, viewports: results.length }, null, 2));
  process.exit(allPassed ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
