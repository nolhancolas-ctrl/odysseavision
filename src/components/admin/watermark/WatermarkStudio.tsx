"use client";

import { Archive, Check, Download, LockKeyhole, Plus, SlidersHorizontal, Trash2, UploadCloud, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import {
  DEFAULT_EXPORT_SETTINGS,
  DEFAULT_WATERMARK_APPEARANCE,
  EMPTY_WATERMARK_BATCH,
  MAX_WATERMARK_FILES,
  watermarkBatchReducer,
  type WatermarkPhoto,
} from "@/lib/admin/watermarkBatch";
import {
  buildWatermarkZip, decodeLocalImage, downloadLocalBlob, fetchWatermarkBlob, processWatermarkFile,
  type WatermarkAppearance, type WatermarkExportSettings,
} from "@/lib/admin/watermarkStudio";
import { ExportControls, StudioSection, controlButtonClass } from "./WatermarkControls";
import { WatermarkPreview } from "./WatermarkPreview";
import { WatermarkSettingsDialog, type WatermarkOwner } from "./WatermarkSettingsDialog";
import styles from "./WatermarkStudio.module.css";

type Props = {
  watermarkSources: { andrew: string; morgane: string };
  defaultOwner: "andrew" | "morgane";
};
const ACCEPTED_EXTENSIONS = /\.(avif|bmp|heic|heif|jfif|jpe?g|png|tiff?|webp)$/i;

function formatBytes(bytes: number) {
  return bytes < 1_000_000 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1_000_000).toFixed(1)} MB`;
}
function fileId(file: File) { return `${file.name}-${file.size}-${file.lastModified}`; }
function errorMessage(error: unknown, fallback: string) { return error instanceof Error ? error.message : fallback; }

export function WatermarkStudio({ watermarkSources, defaultOwner }: Props) {
  const [batch, dispatch] = useReducer(watermarkBatchReducer, EMPTY_WATERMARK_BATCH);
  const { photos, selectedId } = batch;
  const [owner, setOwner] = useState<WatermarkOwner>(defaultOwner);
  const [customWatermark, setCustomWatermark] = useState<File | null>(null);
  const [settings, setSettings] = useState(DEFAULT_EXPORT_SETTINGS);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isZipping, setIsZipping] = useState(false);
  const [notice, setNotice] = useState("");
  const [globalError, setGlobalError] = useState("");
  const urlsRef = useRef(new Set<string>());
  const busyRef = useRef(false);
  const cancelledRef = useRef(false);
  const mountedRef = useRef(true);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    mountedRef.current = true;
    const urls = urlsRef.current;
    return () => {
      mountedRef.current = false;
      cancelledRef.current = true;
      for (const url of urls) URL.revokeObjectURL(url);
    };
  }, []);

  const selected = photos.find((photo) => photo.id === selectedId) ?? photos[0];
  const appearance = selected?.appearance ?? DEFAULT_WATERMARK_APPEARANCE;
  const watermarkSource = owner === "custom" ? customWatermark : watermarkSources[owner];
  const completed = useMemo(() => photos.filter((photo) => photo.status === "complete" && photo.output), [photos]);
  const pending = photos.filter((photo) => photo.status !== "complete");
  const busy = isProcessing || isZipping;

  const selectPhoto = useCallback((id: string) => dispatch({ type: "select", id }), []);
  const closeDialog = useCallback(() => setDialogOpen(false), []);

  const updateSettings = useCallback((patch: Partial<WatermarkExportSettings>) => {
    if (busyRef.current) return;
    setSettings((current) => ({ ...current, ...patch }));
    dispatch({ type: "invalidate-all" });
    setNotice("");
  }, []);

  const selectOwner = useCallback((nextOwner: WatermarkOwner) => {
    if (busyRef.current) return;
    setOwner(nextOwner);
    dispatch({ type: "invalidate-all" });
    setNotice("");
  }, []);

  const updateAppearance = useCallback((patch: Partial<WatermarkAppearance>) => {
    if (busyRef.current || !selectedId) return;
    dispatch({ type: "appearance", id: selectedId, patch });
    setNotice("");
  }, [selectedId]);

  const addFiles = useCallback((incoming: FileList | File[]) => {
    if (busyRef.current) return;
    const candidates = Array.from(incoming).filter((file) => file.type.startsWith("image/") || ACCEPTED_EXTENSIONS.test(file.name));
    if (candidates.length === 0) {
      setGlobalError("No supported image was found in this selection.");
      return;
    }
    const ids = new Set(photos.map((photo) => photo.id));
    const unique = candidates.filter((file) => {
      const id = fileId(file);
      if (ids.has(id)) return false;
      ids.add(id);
      return true;
    });
    const room = MAX_WATERMARK_FILES - photos.length;
    const additions: WatermarkPhoto[] = unique.slice(0, room).map((file) => {
      const previewUrl = URL.createObjectURL(file);
      urlsRef.current.add(previewUrl);
      return { id: fileId(file), file, previewUrl, status: "ready" };
    });
    dispatch({ type: "add", photos: additions });
    setGlobalError(unique.length > room ? `A batch holds up to ${MAX_WATERMARK_FILES} photos. ${unique.length - room} files were not added.` : "");
    setNotice(unique.length === 0 ? "These photos are already in the batch." : "");
  }, [photos]);

  const removePhoto = useCallback((id: string) => {
    if (busyRef.current) return;
    const photo = photos.find((item) => item.id === id);
    if (photo) { URL.revokeObjectURL(photo.previewUrl); urlsRef.current.delete(photo.previewUrl); }
    dispatch({ type: "remove", id });
  }, [photos]);

  const clearAll = useCallback(() => {
    if (busyRef.current) return;
    for (const photo of photos) { URL.revokeObjectURL(photo.previewUrl); urlsRef.current.delete(photo.previewUrl); }
    dispatch({ type: "clear" });
    setDialogOpen(false);
    setNotice("");
    setGlobalError("");
  }, [photos]);

  const runProcessing = useCallback(async () => {
    if (busyRef.current || !watermarkSource || pending.length === 0) return;
    busyRef.current = true;
    cancelledRef.current = false;
    setIsProcessing(true);
    setGlobalError("");
    setNotice("");
    let mark: Awaited<ReturnType<typeof decodeLocalImage>> | undefined;
    let failures = 0;
    try {
      const blob = typeof watermarkSource === "string" ? await fetchWatermarkBlob(watermarkSource) : watermarkSource;
      if (cancelledRef.current) return;
      mark = await decodeLocalImage(blob);
      for (const photo of pending) {
        if (cancelledRef.current) break;
        dispatch({ type: "processing", id: photo.id });
        try {
          const output = await processWatermarkFile(photo.file, mark, { ...settings, ...(photo.appearance ?? DEFAULT_WATERMARK_APPEARANCE) });
          if (mountedRef.current) dispatch({ type: "complete", id: photo.id, output });
        } catch (error) {
          failures += 1;
          if (mountedRef.current) dispatch({ type: "error", id: photo.id, error: errorMessage(error, "This photo could not be processed.") });
        }
        // Yield without depending on animation frames, which pause in background tabs.
        await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
      }
      if (mountedRef.current) setNotice(cancelledRef.current
        ? "Processing stopped. Completed files remain available."
        : failures ? `Processing finished with ${failures} failed photo(s). Completed files are available.`
          : "Processing complete. Your files are ready to download.");
    } catch (error) {
      if (mountedRef.current) setGlobalError(errorMessage(error, "Processing could not start."));
    } finally {
      mark?.close();
      busyRef.current = false;
      if (mountedRef.current) setIsProcessing(false);
    }
  }, [pending, watermarkSource, settings]);

  const downloadZip = useCallback(async () => {
    if (busyRef.current || completed.length === 0) return;
    busyRef.current = true;
    setIsZipping(true);
    setGlobalError("");
    try {
      const zip = await buildWatermarkZip(completed.map((photo) => ({ blob: photo.output!.blob, filename: photo.output!.filename })));
      if (mountedRef.current) downloadLocalBlob(zip, `odyssea-watermarked-${Date.now()}.zip`);
    } catch (error) {
      if (mountedRef.current) setGlobalError(errorMessage(error, "The ZIP could not be created."));
    } finally {
      busyRef.current = false;
      if (mountedRef.current) setIsZipping(false);
    }
  }, [completed]);

  return (
    <div className="space-y-6">
      <input ref={fileInputRef} type="file" multiple
        accept="image/*,.avif,.bmp,.heic,.heif,.jfif,.jpg,.jpeg,.png,.tif,.tiff,.webp"
        aria-label="Add photos" disabled={busy} className="sr-only"
        onChange={(event) => { if (event.target.files) addFiles(event.target.files); event.target.value = ""; }} />
      <div onDragOver={(event) => { event.preventDefault(); if (!busy) setIsDragging(true); }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(event) => { event.preventDefault(); setIsDragging(false); addFiles(event.dataTransfer.files); }}
        className={`rounded-3xl border border-[#242617]/10 ${isDragging ? "bg-[#b88a3b]/15 ring-2 ring-[#b88a3b]" : "bg-white/45"}`}>
        {photos.length === 0 ? (
          <button type="button" onClick={() => fileInputRef.current?.click()} className="flex min-h-[300px] w-full flex-col items-center justify-center gap-5 p-8 text-center">
            <UploadCloud className="h-16 w-16 text-[#b88a3b]" strokeWidth={1.3} />
            <span className="font-serif text-4xl">Drop your finished photos here</span>
            <span className="max-w-lg text-sm leading-6 text-[#242617]/55">Choose up to {MAX_WATERMARK_FILES} photos. JPEG, PNG, WebP and other browser-readable image formats.</span>
          </button>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-3">
            <div className="flex items-center gap-4">
              <button type="button" aria-label="Add more photos" title="Add more photos" onClick={() => fileInputRef.current?.click()}
                disabled={busy || photos.length >= MAX_WATERMARK_FILES} className="rounded-full bg-[#071321] p-3 text-white disabled:opacity-35"><Plus className="h-6 w-6" /></button>
              <p className="text-sm font-semibold">{photos.length} / {MAX_WATERMARK_FILES} photos selected</p>
            </div>
            <p className="flex items-center gap-2 text-xs text-[#242617]/55"><LockKeyhole className="h-4 w-4" />Local processing · no uploads</p>
          </div>
        )}
      </div>

      {globalError ? <p role="alert" className="rounded-xl bg-red-900/10 px-4 py-3 text-sm text-red-900">{globalError}</p> : null}
      {notice ? <p role="status" className="rounded-xl bg-[#596044]/10 px-4 py-3 text-sm text-[#3d432f]">{notice}</p> : null}

      {selected ? (
        <div className={styles.workspace}>
          <section aria-label="Selected photos" className={`${styles.filesColumn} rounded-3xl border border-[#242617]/10 bg-white/45`}>
            <header className="flex shrink-0 items-center justify-between gap-4 border-b border-[#242617]/10 p-5">
              <div><h2 className="font-serif text-3xl">Selected photos</h2><p className="mt-1 text-xs text-[#242617]/55">Select a photo to preview and adjust its watermark.</p></div>
              <button type="button" onClick={clearAll} disabled={busy} aria-label="Clear all photos" title="Clear all photos" className={controlButtonClass}><Trash2 className="h-4 w-4" /></button>
            </header>
            <div className={styles.photoList} tabIndex={0} aria-label="Photo list">
              {photos.map((photo) => (
                <article key={photo.id} className={`relative min-w-0 overflow-hidden rounded-2xl border-2 ${photo.id === selected.id ? "border-[#b88a3b] bg-[#b88a3b]/5" : "border-transparent bg-[#f4efe4]/70"}`}>
                  <button type="button" onClick={() => selectPhoto(photo.id)} aria-pressed={photo.id === selected.id} aria-label={`Select ${photo.file.name}`} className="block w-full text-left">
                    <img src={photo.previewUrl} alt="" loading="lazy" decoding="async" className="aspect-[4/3] w-full object-cover" />
                    <span className="block p-3">
                      <span className="block truncate pr-6 text-xs font-semibold">{photo.file.name}</span>
                      <span className="mt-1 block text-[10px] text-[#242617]/50">{formatBytes(photo.file.size)}{photo.output ? ` → ${formatBytes(photo.output.blob.size)}` : ""}</span>
                      <span className="mt-1 block text-[10px] text-[#9b712c]">{photo.appearance ? "Custom placement" : "Website defaults"}</span>
                    </span>
                  </button>
                  <button type="button" onClick={() => removePhoto(photo.id)} disabled={busy} aria-label={`Remove ${photo.file.name}`} className="absolute right-2 top-2 rounded-full bg-[#071321]/85 p-1.5 text-white disabled:opacity-35"><X className="h-4 w-4" /></button>
                  {photo.status === "processing" ? <p role="status" className="px-3 pb-3 text-xs">Processing…</p> : null}
                  {photo.error ? <p role="alert" className="px-3 pb-3 text-xs text-red-900">{photo.error}</p> : null}
                  {photo.output ? (
                    <button type="button" onClick={() => downloadLocalBlob(photo.output!.blob, photo.output!.filename)} className="mb-3 ml-3 inline-flex items-center gap-2 text-xs text-[#9b712c]"><Check className="h-3 w-3" /><Download className="h-3 w-3" />Download</button>
                  ) : null}
                </article>
              ))}
            </div>
          </section>

          <div className={styles.optionsColumn} tabIndex={0} aria-label="Watermark and output settings">
            <StudioSection eyebrow="Watermark" title="Selected photo">
              <p className="mb-3 truncate text-xs text-[#242617]/55">{selected.file.name}</p>
              {watermarkSource ? <WatermarkPreview file={selected.file} watermarkSource={watermarkSource} appearance={appearance} compact /> : <p className="text-sm">Choose a watermark in More settings.</p>}
              <p className="mt-3 text-xs leading-5 text-[#242617]/55">{owner === "custom" ? "Custom logo" : `${owner === "andrew" ? "Andrew" : "Morgane"} · logo from website settings`}{selected.appearance ? " · custom placement" : " · website defaults"}</p>
              <button type="button" onClick={() => setDialogOpen(true)} className={`${controlButtonClass} mt-4 inline-flex w-full items-center justify-center gap-2 bg-[#071321] text-white`}><SlidersHorizontal className="h-4 w-4" />More settings</button>
            </StudioSection>
            <StudioSection eyebrow="Output · entire batch" title="Export settings">
              <fieldset disabled={busy} className="min-w-0 disabled:opacity-50"><legend className="sr-only">Batch export settings</legend><ExportControls settings={settings} onChange={updateSettings} /></fieldset>
            </StudioSection>
            <section className="rounded-3xl bg-[#071321] p-5 text-[#f4efe4]">
              <h2 className="font-serif text-3xl">Ready to export</h2>
              <p role="status" className="mt-2 text-sm text-white/65">{completed.length} of {photos.length} photos complete</p>
              <progress max={photos.length} value={completed.length} className="mt-4 h-2 w-full accent-[#d5ad68]" />
              <div className="mt-5 grid gap-3">
                {isProcessing ? (
                  <button type="button" onClick={() => { cancelledRef.current = true; }} className="rounded-full border border-white/25 px-5 py-4 text-xs font-bold">Stop after this photo</button>
                ) : (
                  <button type="button" onClick={runProcessing} disabled={busy || pending.length === 0 || !watermarkSource} className="rounded-full bg-[#d5ad68] px-5 py-4 text-xs font-bold text-[#071321] disabled:opacity-35">{pending.length ? `Process ${pending.length} photo${pending.length === 1 ? "" : "s"}` : "All photos ready"}</button>
                )}
                <button type="button" onClick={downloadZip} disabled={busy || completed.length === 0} className="flex items-center justify-center gap-2 rounded-full border border-white/25 px-5 py-4 text-xs font-bold disabled:opacity-35"><Archive className="h-4 w-4" />{isZipping ? "Building ZIP…" : `Download ZIP (${completed.length})`}</button>
              </div>
            </section>
          </div>
        </div>
      ) : null}

      {dialogOpen && selected ? (
        <WatermarkSettingsDialog photos={photos} selected={selected} appearance={appearance}
          watermarkSource={watermarkSource || ""} owner={owner} customName={customWatermark?.name} disabled={busy}
          onSelect={selectPhoto} onChange={updateAppearance} onOwnerChange={selectOwner}
          onCustomWatermark={(file) => { if (!busyRef.current) { setCustomWatermark(file); selectOwner("custom"); } }}
          onReset={() => { if (!busyRef.current) { dispatch({ type: "reset-appearance", id: selected.id }); setNotice(""); } }}
          onApplyAll={() => { if (!busyRef.current) { dispatch({ type: "apply-to-all", appearance }); setNotice("Watermark appearance applied to all selected photos."); } }}
          onClose={closeDialog} />
      ) : null}
    </div>
  );
}
