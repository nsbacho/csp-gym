// Draws the app's icons into public/: brushed metal with the name cut into it, like the home screen.
// Run `node tools/icon.mjs` after changing it. CHROMIUM can name a browser to use instead of Playwright's own.
import { readFileSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const file = (path) => new URL(`../${path}`, import.meta.url);
// The letters from src/HomeTitle.tsx, with CSP spaced a little wider so both words are the same width.
const CSP = "M4 0H1L0 1V5L1 6H4M10.25 0H7.25L6.25 1V2L7.25 3H9.25L10.25 4V5L9.25 6H6.25M12.5 6.6V0H15.5L16.5 1V2.5L15.5 3.5H12.5";
const GYM = "M4 0H1L0 1V5L1 6H4V3H2.1M5.75 -.6V2L6.75 3H8.75L9.75 2V-.6M7.75 3V6.6M11.5 6.6V0L14 2.7L16.5 0V6.6";
const WIDTH = 16.5, HEIGHT = 14.6;

/** `unit` is the size of one step of the letters' grid. The line is thicker than on the home screen, to read when small. */
function icon(unit, grain) {
  const words = `<path d="${CSP}"/><path d="${GYM}" transform="translate(0 ${HEIGHT - 6})"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="metal" x1="0" y1="0" x2="1" y2=".12"><stop offset="0" stop-color="#c9ced6"/><stop offset=".22" stop-color="#eceef2"/><stop offset=".41" stop-color="#d3d8df"/><stop offset=".6" stop-color="#f4f5f8"/><stop offset=".8" stop-color="#c9ced6"/><stop offset="1" stop-color="#eceef2"/></linearGradient>
    <linearGradient id="cut" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${WIDTH}" y2="3"><stop offset="0" stop-color="#1f2733"/><stop offset=".5" stop-color="#465160"/><stop offset="1" stop-color="#1f2733"/></linearGradient>
  </defs>
  <rect width="512" height="512" fill="url(#metal)"/>${grain ? `
  <image href="${grain}" width="1024" height="512" opacity=".5" preserveAspectRatio="none"/>` : ""}
  <g fill="none" stroke-width="1.2" stroke-miterlimit="2" transform="translate(${(512 - WIDTH * unit) / 2} ${(512 - HEIGHT * unit) / 2}) scale(${unit})">
    <g stroke="#fff" transform="translate(0 .2)">${words}</g>
    <g stroke="url(#cut)">${words}</g>
  </g>
</svg>
`;
}

// The browser tab's icon is too small to show the grain, so it goes without that picture.
writeFileSync(file("public/icon.svg"), icon(24));
const grain = `data:image/png;base64,${readFileSync(file("src/brushed.png")).toString("base64")}`;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
// Android can cut the maskable icon to a circle, so its letters are smaller.
for (const [name, size, unit] of [["apple-touch-icon", 180, 22.5], ["icon-192", 192, 22.5], ["icon-512", 512, 22.5], ["icon-maskable-512", 512, 16]]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>body{margin:0}svg{display:block;width:100vw;height:100vh}</style>${icon(unit, grain)}`);
  await page.screenshot({ path: file(`public/${name}.png`).pathname });
}
await browser.close();
