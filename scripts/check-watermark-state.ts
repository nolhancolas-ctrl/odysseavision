import assert from "node:assert/strict";
import { DEFAULT_WATERMARK_APPEARANCE, EMPTY_WATERMARK_BATCH, watermarkBatchReducer as reduce, type WatermarkPhoto } from "../src/lib/admin/watermarkBatch";
import { buildWatermarkZip, calculateWatermarkPosition, type ProcessedWatermarkFile } from "../src/lib/admin/watermarkStudio";

const photo = (id: string): WatermarkPhoto => ({ id, file: new File([id], `${id}.png`), previewUrl: `blob:${id}`, status: "ready" });
const output: ProcessedWatermarkFile = { blob: new Blob(["export"]), filename: "photo.png", width: 800, height: 600, mimeType: "image/png" };

async function main() {
  let state = reduce(EMPTY_WATERMARK_BATCH, { type: "add", photos: [photo("a"), photo("b"), photo("c")] });
  for (const id of ["a", "b", "c"]) state = reduce(state, { type: "complete", id, output });
  state = reduce(state, { type: "select", id: "b" });
  state = reduce(state, { type: "appearance", id: "b", patch: { position: "top-left", margin: 8 } });
  assert.equal(state.photos[1].appearance?.position, "top-left");
  assert.equal(state.photos[1].output, undefined);
  assert.equal(state.photos[0].output, output, "Editing B must preserve A's generated file");
  assert.equal(state.photos[2].output, output, "Editing B must preserve C's generated file");
  state = reduce(state, { type: "select", id: "a" });
  state = reduce(state, { type: "select", id: "b" });
  assert.equal(state.photos[1].appearance?.margin, 8, "Switching photos must preserve individual placement");
  state = reduce(state, { type: "invalidate-all" });
  assert.equal(state.photos[1].appearance?.position, "top-left", "Export settings must not reset placements");
  state = reduce(state, { type: "reset-appearance", id: "b" });
  assert.equal(state.photos[1].appearance, undefined);
  state = reduce(state, { type: "apply-to-all", appearance: { ...DEFAULT_WATERMARK_APPEARANCE, position: "center" } });
  assert(state.photos.every((item) => item.appearance?.position === "center"));
  state = reduce(state, { type: "remove", id: "b" });
  assert.equal(state.selectedId, "c", "Removing the selected photo must select its neighbor");
  state = reduce(state, { type: "add", photos: [photo("a"), ...Array.from({ length: 102 }, (_, index) => photo(String(index)))] });
  assert.equal(state.photos.length, 100);
  assert.equal(new Set(state.photos.map((item) => item.id)).size, 100, "Duplicate imports must be ignored");
  state = reduce(state, { type: "clear" });
  assert.equal(state.selectedId, null);
  assert.deepEqual(calculateWatermarkPosition(800, 600, 84, 84, 20, "bottom-right"), { x: 696, y: 496 });
  assert.deepEqual(calculateWatermarkPosition(800, 600, 84, 84, 20, "top-left"), { x: 20, y: 20 });

  const zip = new Uint8Array(await (await buildWatermarkZip([{ filename: "photo-été.png", blob: output.blob }])).arrayBuffer());
  assert.equal(new DataView(zip.buffer).getUint32(0, true), 0x04034b50);
  assert.equal(new DataView(zip.buffer).getUint32(zip.length - 22, true), 0x06054b50);
  const duplicateZip = await (await buildWatermarkZip([
    { filename: "same.png", blob: output.blob }, { filename: "same.png", blob: output.blob },
  ])).text();
  assert(duplicateZip.includes("same (2).png"), "Equal filenames must not overwrite one another in an archive");
  console.log("Watermark state: per-photo settings, invalidation, selection, 100-file limit, geometry and ZIP passed.");
}
void main();
