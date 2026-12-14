import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import postcss from "postcss";
import tailwindcss from "@tailwindcss/postcss";

// Optional dependency: install Playwright locally, or point PLAYWRIGHT_MODULE at an existing installation.
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || "playwright");
const { build } = createRequire(import.meta.resolve("tsx"))("esbuild");
const result = await build({
  entryPoints: ["scripts/watermark-studio-harness.tsx"], bundle: true, write: false,
  outdir: "node_modules/.cache/watermark-check", platform: "browser", format: "iife", jsx: "automatic",
  loader: { ".module.css": "local-css" }, define: { "process.env.NODE_ENV": '"development"' },
  plugins: [{ name: "tailwind", setup(builder) {
    builder.onLoad({ filter: /globals\.css$/ }, async ({ path: file }) => ({
      contents: (await postcss([tailwindcss()]).process(await readFile(file, "utf8"), { from: file })).css,
      loader: "css", resolveDir: path.dirname(file),
    }));
  } }],
});
const files = new Map(result.outputFiles.map((file) => [path.basename(file.path), file.contents]));
const html = '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/watermark-studio-harness.css"><div id="root"></div><script src="/watermark-studio-harness.js"></script>';
const mark = '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" fill="red"/></svg>';
const server = createServer((req, res) => {
  if (req.url === "/") { res.setHeader("Content-Type", "text/html"); res.end(html); return; }
  if (req.url === "/mark.svg") { res.setHeader("Content-Type", "image/svg+xml"); res.end(mark); return; }
  const file = files.get(req.url?.slice(1));
  if (!file) { res.writeHead(404).end(); return; }
  res.setHeader("Content-Type", req.url.endsWith(".css") ? "text/css" : "text/javascript");
  res.end(file);
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
let browser;
try {
  browser = await chromium.launch({ headless: true, ...(process.env.WATERMARK_BROWSER_CHANNEL ? { channel: process.env.WATERMARK_BROWSER_CHANNEL } : {}) });
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  const errors = [];
  const uploads = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => { if (request.method() !== "GET") uploads.push(request.url()); });
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  const image = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#0044aa" } }).png().toBuffer();
  const imageFile = (name) => ({ name, mimeType: "image/png", buffer: image });
  await page.getByLabel("Add photos", { exact: true }).setInputFiles([imageFile("a.png"), imageFile("b.png"), imageFile("c.png")]);
  assert.equal(await page.getByText("Drop your finished photos here").count(), 0, "Large drop zone should disappear");
  await page.getByRole("button", { name: "Select b.png", exact: true }).click();
  await page.getByRole("button", { name: "More settings", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Top left", exact: true }).click();
  await dialog.getByRole("button", { name: "Next photo", exact: true }).click();
  assert.equal(await dialog.getByRole("button", { name: "Bottom right", exact: true }).getAttribute("aria-pressed"), "true");
  await dialog.getByRole("button", { name: "Previous photo", exact: true }).click();
  assert.equal(await dialog.getByRole("button", { name: "Top left", exact: true }).getAttribute("aria-pressed"), "true");
  await dialog.getByRole("button", { name: "Done", exact: true }).click();
  assert.equal(await page.getByRole("button", { name: "More settings", exact: true }).evaluate((element) => element === document.activeElement), true, "Dialog closing must restore focus to its opener");
  await page.getByRole("button", { name: "PNG", exact: true }).click();
  await page.getByRole("button", { name: "Process 3 photos", exact: true }).click();
  await page.getByRole("button", { name: "All photos ready", exact: true }).waitFor({ timeout: 30000 });
  const downloadPromise = page.waitForEvent("download");
  const bCard = page.locator("article").filter({ has: page.getByRole("button", { name: "Select b.png", exact: true }) });
  await bCard.getByRole("button", { name: "Download", exact: true }).click();
  const stream = await (await downloadPromise).createReadStream();
  const parts = [];
  for await (const part of stream) parts.push(part);
  const exported = await sharp(Buffer.concat(parts)).ensureAlpha().raw().toBuffer();
  const pixel = (x, y) => [...exported.subarray((y * 800 + x) * 4, (y * 800 + x) * 4 + 3)];
  assert(pixel(40, 40)[0] > 100, "B's export should have a white watermark at the top left");
  assert(pixel(740, 540)[0] < 20, "B must not inherit A's bottom-right placement");
  await page.getByRole("button", { name: "More settings", exact: true }).click();
  await dialog.getByRole("button", { name: "Center", exact: true }).click();
  await page.keyboard.press("Escape");
  assert.equal(await page.getByRole("button", { name: "Download", exact: true }).count(), 2, "Only B's export should be invalidated");
  await page.getByRole("button", { name: "Process 1 photo", exact: true }).waitFor();
  await page.getByLabel("Add photos", { exact: true }).setInputFiles(Array.from({ length: 102 }, (_, index) => imageFile(`batch-${index}.png`)));
  assert.equal(await page.getByRole("button", { name: /^Select .*\.png$/ }).count(), 100);
  await page.getByText("100 / 100 photos selected", { exact: true }).waitFor();
  const rightBefore = await page.getByLabel("Watermark and output settings", { exact: true }).evaluate((element) => element.scrollTop);
  await page.getByLabel("Photo list", { exact: true }).evaluate((element) => { element.scrollTop = 500; });
  const leftScrolled = await page.getByLabel("Photo list", { exact: true }).evaluate((element) => element.scrollTop);
  assert(leftScrolled > 0, "Photo column should scroll independently");
  assert.equal(await page.getByLabel("Watermark and output settings", { exact: true }).evaluate((element) => element.scrollTop), rightBefore);
  await page.getByLabel("Watermark and output settings", { exact: true }).evaluate((element) => { element.scrollTop = 300; });
  assert.equal(await page.getByLabel("Photo list", { exact: true }).evaluate((element) => element.scrollTop), leftScrolled);
  await page.getByRole("button", { name: "Process 98 photos", exact: true }).click();
  await page.getByRole("button", { name: "All photos ready", exact: true }).waitFor({ timeout: 60000 });
  const zipDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download ZIP (100)", exact: true }).click();
  const zipStream = await (await zipDownload).createReadStream();
  const zipParts = [];
  for await (const part of zipStream) zipParts.push(part);
  const zipData = Buffer.concat(zipParts);
  assert.equal(zipData.readUInt16LE(zipData.length - 12), 100, "ZIP must contain all 100 generated files");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "More settings", exact: true }).click();
  await dialog.getByRole("button", { name: "Bottom center", exact: true }).click();
  await dialog.getByRole("button", { name: "Done", exact: true }).click();
  assert.equal(await page.evaluate(() => document.body.style.overflow), "", "Closing the dialog must restore page scrolling");
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false, "Mobile must not overflow horizontally");
  assert.deepEqual(errors, [], "No browser runtime errors");
  assert.deepEqual(uploads, [], "Photos must never be uploaded");
  const screenshotDir = "node_modules/.cache/watermark-check";
  await mkdir(screenshotDir, { recursive: true });
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.getByRole("button", { name: "More settings", exact: true }).click();
  await page.screenshot({ path: `${screenshotDir}/dialog.png` });
  console.log("Watermark browser: per-photo preview/export, 100 files, independent scrolling, compact add button, mobile modal, focus/scroll restoration and no uploads passed.");
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}
