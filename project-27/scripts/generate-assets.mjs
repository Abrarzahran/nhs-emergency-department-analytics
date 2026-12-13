// Renders PWA icons and iOS splash screens from the logo using the pre-installed Chromium via Playwright.
import { chromium } from 'playwright';
import { mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const svg = readFileSync(path.join(root, 'public/icons/icon.svg'), 'utf8');
mkdirSync(path.join(root, 'public/icons'), { recursive: true }); mkdirSync(path.join(root, 'public/splash'), { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
const page = await browser.newPage();
async function shot(html, w, h, out) { await page.setViewportSize({ width: w, height: h }); await page.setContent(html); await page.screenshot({ path: path.join(root, out) }); console.log('wrote', out); }
const data = 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
const icon = (size, pad) => `<body style="margin:0;background:#0f1412"><div style="width:${size}px;height:${size}px;display:grid;place-items:center"><img src="${data}" style="width:${size * (1 - pad * 2)}px;height:${size * (1 - pad * 2)}px;border-radius:${pad ? 0 : size * 0.22}px"></div></body>`;
await shot(icon(180, 0), 180, 180, 'public/icons/apple-touch-icon.png');
await shot(icon(192, 0), 192, 192, 'public/icons/icon-192.png');
await shot(icon(512, 0), 512, 512, 'public/icons/icon-512.png');
await shot(icon(512, 0.12), 512, 512, 'public/icons/icon-maskable-512.png');
const hi = await browser.newContext({ deviceScaleFactor: 3 }); const hp = await hi.newPage();
for (const [w, h] of [[390, 844], [393, 852], [402, 874], [428, 926], [430, 932], [440, 956]]) {
  await hp.setViewportSize({ width: w, height: h });
  await hp.setContent(`<body style="margin:0;background:#0a0b0c;width:${w}px;height:${h}px;display:grid;place-items:center"><img src="${data}" style="width:96px;height:96px;border-radius:22px"></body>`);
  await hp.screenshot({ path: path.join(root, `public/splash/${w}x${h}.png`) }); console.log('wrote splash', w, h);
}
await browser.close();
