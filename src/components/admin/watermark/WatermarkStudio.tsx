"use client";

import {
  Archive,
  Check,
  Download,
  FileImage,
  ImagePlus,
  LockKeyhole,
  RotateCcw,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";
import {
  type ChangeEvent,
  type DragEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  buildWatermarkZip,
  decodeLocalImage,
  downloadLocalBlob,
  fetchWatermarkBlob,
  processWatermarkFile,
  type ProcessedWatermarkFile,
  type WatermarkCompression,
  type WatermarkOutputFormat,
  type WatermarkPosition,
  type WatermarkStudioSettings,
} from "@/lib/admin/watermarkStudio";

type WatermarkOwner = "andrew" | "morgane" | "custom";
type PhotoStatus = "ready" | "processing" | "complete" | "error";

type PhotoItem = {
  id: string;
  file: File;
  previewUrl: string;
  status: PhotoStatus;
  output?: ProcessedWatermarkFile;
  error?: string;
};

type WatermarkStudioProps = {
  watermarkSources: {
    andrew: string;
    morgane: string;
  };
  defaultOwner: "andrew" | "morgane";
};

const MAX_FILES = 50;
const ACCEPTED_EXTENSIONS =
  /\.(avif|bmp|heic|heif|jfif|jpe?g|png|tiff?|webp)$/i;

const DEFAULT_SETTINGS: WatermarkStudioSettings = {
  position: "bottom-right",
  watermarkSize: 16,
  opacity: 70,
  margin: 4,
  resizeEnabled: false,
  maxLongEdge: 2400,
  compression: "maximum",
  outputFormat: "original",
  preserveMetadata: true,
};

const POSITION_OPTIONS: Array<{
  value: WatermarkPosition;
  label: string;
}> = [
  { value: "top-left", label: "Top left" },
  { value: "top-center", label: "Top center" },
  { value: "top-right", label: "Top right" },
  { value: "center-left", label: "Center left" },
  { value: "center", label: "Center" },
  { value: "center-right", label: "Center right" },
  { value: "bottom-left", label: "Bottom left" },
  { value: "bottom-center", label: "Bottom center" },
  { value: "bottom-right", label: "Bottom right" },
];

const PREVIEW_POSITION_CLASSES: Record<WatermarkPosition, string> = {
  "top-left": "left-[4%] top-[4%]",
  "top-center": "left-1/2 top-[4%] -translate-x-1/2",
  "top-right": "right-[4%] top-[4%]",
  "center-left": "left-[4%] top-1/2 -translate-y-1/2",
  center: "left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2",
  "center-right": "right-[4%] top-1/2 -translate-y-1/2",
  "bottom-left": "bottom-[4%] left-[4%]",
  "bottom-center": "bottom-[4%] left-1/2 -translate-x-1/2",
  "bottom-right": "bottom-[4%] right-[4%]",
};

function formatBytes(bytes: number) {
  if (bytes < 1_000_000) return `${Math.max(1, Math.round(bytes / 1_000))} KB`;
  return `${(bytes / 1_000_000).toFixed(bytes >= 10_000_000 ? 0 : 1)} MB`;
}

function makePhotoId(file: File) {
  return `${file.name}-${file.size}-${file.lastModified}`;
}

function isAcceptedImage(file: File) {
  return file.type.startsWith("image/") || ACCEPTED_EXTENSIONS.test(file.name);
}

function StudioSection({
  eyebrow,
  title,
  children,
}: {
  eyebrow: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-[1.75rem] border border-[#242617]/10 bg-white/45 p-5 shadow-[0_16px_45px_rgba(20,20,10,0.04)] sm:p-6">
      <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#b88a3b]">
        {eyebrow}
      </p>
      <h2 className="mt-2 font-serif text-3xl text-[#242617]">{title}</h2>
      <div className="mt-5">{children}</div>
    </section>
  );
}

function RangeField({
  label,
  value,
  min,
  max,
  suffix,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  suffix: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="block">
      <span className="flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.16em] text-[#242617]/50">
        <span>{label}</span>
        <span>{value}{suffix}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="mt-3 h-2 w-full cursor-pointer accent-[#b88a3b]"
      />
    </label>
  );
}

function SegmentedControl<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset>
      <legend className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#242617]/50">
        {label}
      </legend>
      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            onClick={() => onChange(option.value)}
            className={`rounded-xl border px-3 py-3 text-[10px] font-bold uppercase tracking-[0.14em] transition ${
              value === option.value
                ? "border-[#071321] bg-[#071321] text-[#f4efe4]"
                : "border-[#242617]/10 bg-[#f4efe4]/55 text-[#242617]/55 hover:border-[#b88a3b]/60"
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function WatermarkStudio({
  watermarkSources,
  defaultOwner,
}: WatermarkStudioProps) {
  const [photos, setPhotos] = useState<PhotoItem[]>([]);
  const [owner, setOwner] = useState<WatermarkOwner>(defaultOwner);
  const [customWatermark, setCustomWatermark] = useState<File | null>(null);
  const [customWatermarkUrl, setCustomWatermarkUrl] = useState("");
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isZipping, setIsZipping] = useState(false);
  const [notice, setNotice] = useState("");
  const [globalError, setGlobalError] = useState("");
  const previewUrlsRef = useRef(new Set<string>());
  const cancelledRef = useRef(false);

  useEffect(() => {
    return () => {
      for (const url of previewUrlsRef.current) URL.revokeObjectURL(url);
    };
  }, []);

  useEffect(() => {
    if (!customWatermark) {
      setCustomWatermarkUrl("");
      return;
    }

    const url = URL.createObjectURL(customWatermark);
    setCustomWatermarkUrl(url);

    return () => URL.revokeObjectURL(url);
  }, [customWatermark]);

  const clearProcessedOutputs = useCallback(() => {
    setPhotos((current) =>
      current.map((photo) => ({
        ...photo,
        status: "ready",
        output: undefined,
        error: undefined,
      })),
    );
    setNotice("");
  }, []);

  const updateSettings = useCallback(
    (patch: Partial<WatermarkStudioSettings>) => {
      clearProcessedOutputs();
      setSettings((current) => ({ ...current, ...patch }));
    },
    [clearProcessedOutputs],
  );

  const selectOwner = useCallback(
    (nextOwner: WatermarkOwner) => {
      clearProcessedOutputs();
      setOwner(nextOwner);
    },
    [clearProcessedOutputs],
  );

  const addFiles = useCallback((incoming: FileList | File[]) => {
    const candidates = Array.from(incoming).filter(isAcceptedImage);

    if (candidates.length === 0) {
      setGlobalError("No supported image was found in this selection.");
      return;
    }

    setPhotos((current) => {
      const existing = new Set(current.map((photo) => photo.id));
      const room = Math.max(0, MAX_FILES - current.length);
      const additions = candidates
        .filter((file) => !existing.has(makePhotoId(file)))
        .slice(0, room)
        .map((file) => {
          const previewUrl = URL.createObjectURL(file);
          previewUrlsRef.current.add(previewUrl);

          return {
            id: makePhotoId(file),
            file,
            previewUrl,
            status: "ready" as const,
          };
        });

      return [...current, ...additions];
    });
    setGlobalError(
      candidates.length > MAX_FILES
        ? `Only the first ${MAX_FILES} files were added.`
        : "",
    );
    setNotice("");
  }, []);

  const handleFileInput = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      if (event.target.files) addFiles(event.target.files);
      event.target.value = "";
    },
    [addFiles],
  );

  const handleDrop = useCallback(
    (event: DragEvent<HTMLLabelElement>) => {
      event.preventDefault();
      setIsDragging(false);
      addFiles(event.dataTransfer.files);
    },
    [addFiles],
  );

  const removePhoto = useCallback((id: string) => {
    setPhotos((current) => {
      const target = current.find((photo) => photo.id === id);
      if (target) {
        URL.revokeObjectURL(target.previewUrl);
        previewUrlsRef.current.delete(target.previewUrl);
      }
      return current.filter((photo) => photo.id !== id);
    });
  }, []);

  const clearAll = useCallback(() => {
    for (const photo of photos) {
      URL.revokeObjectURL(photo.previewUrl);
      previewUrlsRef.current.delete(photo.previewUrl);
    }
    setPhotos([]);
    setNotice("");
    setGlobalError("");
  }, [photos]);

  const processedPhotos = useMemo(
    () => photos.filter((photo) => photo.status === "complete" && photo.output),
    [photos],
  );
  const completedCount = processedPhotos.length;
  const previewPhoto = photos[0];
  const activeWatermarkSource = owner === "custom"
    ? customWatermarkUrl
    : watermarkSources[owner];
  const canProcess =
    photos.length > 0 &&
    Boolean(owner === "custom" ? customWatermark : activeWatermarkSource) &&
    !isProcessing;

  const runProcessing = useCallback(async () => {
    if (!canProcess) return;

    setIsProcessing(true);
    setGlobalError("");
    setNotice("");
    cancelledRef.current = false;
    clearProcessedOutputs();

    let watermarkImage: Awaited<ReturnType<typeof decodeLocalImage>> | null = null;

    try {
      const watermarkBlob = owner === "custom"
        ? customWatermark
        : await fetchWatermarkBlob(activeWatermarkSource);

      if (!watermarkBlob) throw new Error("Choose a custom watermark file first.");
      watermarkImage = await decodeLocalImage(watermarkBlob);

      for (const photo of photos) {
        if (cancelledRef.current) break;

        setPhotos((current) =>
          current.map((item) =>
            item.id === photo.id
              ? { ...item, status: "processing", error: undefined }
              : item,
          ),
        );

        try {
          const output = await processWatermarkFile(
            photo.file,
            watermarkImage,
            settings,
          );
          setPhotos((current) =>
            current.map((item) =>
              item.id === photo.id
                ? { ...item, status: "complete", output, error: undefined }
                : item,
            ),
          );
        } catch (error) {
          const message = error instanceof Error
            ? error.message
            : "The image could not be processed.";
          setPhotos((current) =>
            current.map((item) =>
              item.id === photo.id
                ? { ...item, status: "error", output: undefined, error: message }
                : item,
            ),
          );
        }

        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      }

      setNotice(
        cancelledRef.current
          ? "Processing stopped. Completed files remain available."
          : "Processing complete. Your original files never left this device.",
      );
    } catch (error) {
      setGlobalError(
        error instanceof Error ? error.message : "Processing could not start.",
      );
    } finally {
      watermarkImage?.close();
      setIsProcessing(false);
    }
  }, [
    activeWatermarkSource,
    canProcess,
    clearProcessedOutputs,
    customWatermark,
    owner,
    photos,
    settings,
  ]);

  const downloadZip = useCallback(async () => {
    if (processedPhotos.length === 0 || isZipping) return;

    setIsZipping(true);
    setGlobalError("");

    try {
      const zip = await buildWatermarkZip(
        processedPhotos.map((photo) => ({
          blob: photo.output!.blob,
          filename: photo.output!.filename,
        })),
      );
      downloadLocalBlob(zip, `odyssea-watermarked-${Date.now()}.zip`);
    } catch (error) {
      setGlobalError(
        error instanceof Error ? error.message : "The ZIP could not be created.",
      );
    } finally {
      setIsZipping(false);
    }
  }, [isZipping, processedPhotos]);

  return (
    <div className="space-y-7">
      <section className="overflow-hidden rounded-[2rem] border border-[#242617]/10 bg-white/45 shadow-[0_20px_60px_rgba(20,20,10,0.06)]">
        <label
          onDragEnter={(event) => {
            event.preventDefault();
            setIsDragging(true);
          }}
          onDragOver={(event) => event.preventDefault()}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`flex min-h-[300px] cursor-pointer flex-col items-center justify-center px-6 py-14 text-center transition ${
            isDragging
              ? "bg-[#b88a3b]/12 ring-2 ring-inset ring-[#b88a3b]"
              : "bg-[radial-gradient(circle_at_top,#ffffff_0%,#f4efe4_75%)] hover:bg-[#f4efe4]"
          }`}
        >
          <input
            type="file"
            multiple
            accept="image/*,.avif,.bmp,.heic,.heif,.jfif,.jpg,.jpeg,.png,.tif,.tiff,.webp"
            onChange={handleFileInput}
            className="sr-only"
          />
          <span className="flex h-24 w-24 items-center justify-center rounded-full border border-[#b88a3b]/35 bg-[#b88a3b]/10 text-[#9b712c] shadow-[0_14px_35px_rgba(184,138,59,0.12)]">
            <UploadCloud className="h-10 w-10" strokeWidth={1.4} />
          </span>
          <h2 className="mt-7 font-serif text-4xl text-[#242617]">
            Drop your finished photos here
          </h2>
          <p className="mt-3 max-w-xl text-sm leading-6 text-[#242617]/50">
            JPEG, PNG, WebP, HEIC, TIFF and other browser-readable image files.
            Up to {MAX_FILES} photos per batch.
          </p>
          <span className="mt-6 rounded-full bg-[#071321] px-6 py-3 text-[10px] font-bold uppercase tracking-[0.2em] text-[#f4efe4]">
            Choose files
          </span>
        </label>

        <div className="flex flex-col gap-3 border-t border-[#242617]/10 bg-[#071321] px-6 py-4 text-[#f4efe4] sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <LockKeyhole className="h-5 w-5 text-[#d5ad68]" />
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em]">
                Local and private
              </p>
              <p className="mt-1 text-xs text-[#f4efe4]/55">
                Photos are processed in this browser and are never uploaded to Blob.
              </p>
            </div>
          </div>
          <p className="text-xs text-[#f4efe4]/50">
            {photos.length} / {MAX_FILES} files selected
          </p>
        </div>
      </section>

      {photos.length > 0 ? (
        <div className="grid min-w-0 gap-7 2xl:grid-cols-[minmax(0,1.15fr)_minmax(360px,0.85fr)]">
          <div className="min-w-0 space-y-7">
            <StudioSection eyebrow="Preview" title="Watermark placement">
              <div className="relative flex min-h-[420px] items-center justify-center overflow-hidden rounded-[1.35rem] bg-[#071321] p-5">
                {previewPhoto ? (
                  <div className="relative max-h-[620px] max-w-full overflow-hidden rounded-xl">
                    <img
                      src={previewPhoto.previewUrl}
                      alt={`Preview of ${previewPhoto.file.name}`}
                      className="max-h-[600px] max-w-full object-contain"
                    />
                    {activeWatermarkSource ? (
                      <img
                        src={activeWatermarkSource}
                        alt=""
                        aria-hidden="true"
                        className={`pointer-events-none absolute max-h-[40%] object-contain drop-shadow-[0_3px_10px_rgba(0,0,0,0.45)] ${PREVIEW_POSITION_CLASSES[settings.position]}`}
                        style={{
                          width: `${settings.watermarkSize}%`,
                          opacity: settings.opacity / 100,
                        }}
                      />
                    ) : null}
                  </div>
                ) : null}
              </div>
              <p className="mt-3 text-xs leading-5 text-[#242617]/45">
                The preview shows placement and opacity. The final mark is calculated
                from each photo&apos;s real pixel dimensions.
              </p>
            </StudioSection>

            <StudioSection eyebrow="Batch" title="Selected photos">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-[#242617]/55">
                  Files are processed one at a time to keep large batches stable.
                </p>
                <button
                  type="button"
                  onClick={clearAll}
                  disabled={isProcessing}
                  className="inline-flex items-center gap-2 rounded-full border border-red-900/15 px-4 py-2 text-[10px] font-bold uppercase tracking-[0.14em] text-red-900/55 transition hover:bg-red-900/5 disabled:opacity-40"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Clear all
                </button>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {photos.map((photo) => (
                  <article
                    key={photo.id}
                    className="min-w-0 overflow-hidden rounded-2xl border border-[#242617]/10 bg-[#f4efe4]/50"
                  >
                    <div className="relative aspect-[4/3] bg-[#071321]/5">
                      <img
                        src={photo.previewUrl}
                        alt=""
                        className="h-full w-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => removePhoto(photo.id)}
                        disabled={isProcessing}
                        aria-label={`Remove ${photo.file.name}`}
                        className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-[#071321]/85 text-white transition hover:bg-red-900 disabled:opacity-40"
                      >
                        <X className="h-4 w-4" />
                      </button>
                      {photo.status === "processing" ? (
                        <div className="absolute inset-0 flex items-center justify-center bg-[#071321]/65 text-[10px] font-bold uppercase tracking-[0.18em] text-white">
                          Processing…
                        </div>
                      ) : null}
                      {photo.status === "complete" ? (
                        <span className="absolute bottom-2 right-2 flex h-8 w-8 items-center justify-center rounded-full bg-[#596044] text-white">
                          <Check className="h-4 w-4" />
                        </span>
                      ) : null}
                    </div>
                    <div className="p-3">
                      <p className="truncate text-xs font-semibold text-[#242617]">
                        {photo.file.name}
                      </p>
                      <p className="mt-1 text-[10px] uppercase tracking-[0.12em] text-[#242617]/40">
                        {formatBytes(photo.file.size)}
                        {photo.output
                          ? ` → ${formatBytes(photo.output.blob.size)}`
                          : ""}
                      </p>
                      {photo.error ? (
                        <p className="mt-2 text-xs leading-4 text-red-900/65">
                          {photo.error}
                        </p>
                      ) : null}
                      {photo.output ? (
                        <button
                          type="button"
                          onClick={() =>
                            downloadLocalBlob(
                              photo.output!.blob,
                              photo.output!.filename,
                            )
                          }
                          className="mt-3 inline-flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.14em] text-[#9b712c] transition hover:text-[#242617]"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Download
                        </button>
                      ) : null}
                    </div>
                  </article>
                ))}
              </div>
            </StudioSection>
          </div>

          <div className="min-w-0 space-y-7 2xl:sticky 2xl:top-6 2xl:self-start">
            <StudioSection eyebrow="Watermark" title="Choose the mark">
              <div className="grid gap-3 sm:grid-cols-3 2xl:grid-cols-1">
                {(["andrew", "morgane"] as const).map((watermarkOwner) => (
                  <button
                    key={watermarkOwner}
                    type="button"
                    onClick={() => selectOwner(watermarkOwner)}
                    className={`flex min-h-24 items-center gap-4 rounded-2xl border p-4 text-left transition ${
                      owner === watermarkOwner
                        ? "border-[#b88a3b] bg-[#b88a3b]/10"
                        : "border-[#242617]/10 bg-[#f4efe4]/45 hover:border-[#b88a3b]/45"
                    }`}
                  >
                    <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-[#071321] p-2">
                      {watermarkSources[watermarkOwner] ? (
                        <img
                          src={watermarkSources[watermarkOwner]}
                          alt=""
                          className="h-full w-full object-contain"
                        />
                      ) : (
                        <FileImage className="h-7 w-7 text-white/55" />
                      )}
                    </span>
                    <span>
                      <span className="block text-xs font-bold uppercase tracking-[0.16em] text-[#242617]">
                        {watermarkOwner}
                      </span>
                      <span className="mt-1 block text-xs text-[#242617]/45">
                        From SEO settings
                      </span>
                    </span>
                  </button>
                ))}

                <label
                  className={`flex min-h-24 cursor-pointer items-center gap-4 rounded-2xl border p-4 transition ${
                    owner === "custom"
                      ? "border-[#b88a3b] bg-[#b88a3b]/10"
                      : "border-[#242617]/10 bg-[#f4efe4]/45 hover:border-[#b88a3b]/45"
                  }`}
                >
                  <input
                    type="file"
                    accept="image/*,.svg"
                    className="sr-only"
                    onChange={(event) => {
                      const file = event.target.files?.[0] ?? null;
                      setCustomWatermark(file);
                      selectOwner("custom");
                      event.target.value = "";
                    }}
                  />
                  <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-[#071321] text-white/70">
                    {customWatermarkUrl ? (
                      <img
                        src={customWatermarkUrl}
                        alt=""
                        className="h-full w-full object-contain p-2"
                      />
                    ) : (
                      <ImagePlus className="h-7 w-7" />
                    )}
                  </span>
                  <span>
                    <span className="block text-xs font-bold uppercase tracking-[0.16em] text-[#242617]">
                      Custom
                    </span>
                    <span className="mt-1 block text-xs text-[#242617]/45">
                      Session only
                    </span>
                  </span>
                </label>
              </div>

              <div className="mt-6">
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#242617]/50">
                  Position
                </p>
                <div className="mt-3 grid w-full max-w-[190px] grid-cols-3 gap-2">
                  {POSITION_OPTIONS.map((position) => (
                    <button
                      key={position.value}
                      type="button"
                      onClick={() => updateSettings({ position: position.value })}
                      title={position.label}
                      aria-label={position.label}
                      aria-pressed={settings.position === position.value}
                      className={`aspect-square rounded-lg border transition ${
                        settings.position === position.value
                          ? "border-[#071321] bg-[#071321]"
                          : "border-[#242617]/15 bg-[#f4efe4]/55 hover:border-[#b88a3b]"
                      }`}
                    >
                      <span
                        className={`mx-auto block h-2.5 w-2.5 rounded-full ${
                          settings.position === position.value
                            ? "bg-[#d5ad68]"
                            : "bg-[#242617]/30"
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-6 space-y-6">
                <RangeField
                  label="Size"
                  value={settings.watermarkSize}
                  min={5}
                  max={40}
                  suffix="%"
                  onChange={(watermarkSize) => updateSettings({ watermarkSize })}
                />
                <RangeField
                  label="Opacity"
                  value={settings.opacity}
                  min={10}
                  max={100}
                  suffix="%"
                  onChange={(opacity) => updateSettings({ opacity })}
                />
                <RangeField
                  label="Edge margin"
                  value={settings.margin}
                  min={0}
                  max={15}
                  suffix="%"
                  onChange={(margin) => updateSettings({ margin })}
                />
              </div>
            </StudioSection>

            <StudioSection eyebrow="Output" title="Export settings">
              <div className="space-y-7">
                <SegmentedControl<WatermarkCompression>
                  label="Compression"
                  value={settings.compression}
                  options={[
                    { value: "maximum", label: "None" },
                    { value: "light", label: "Light" },
                    { value: "balanced", label: "Balanced" },
                  ]}
                  onChange={(compression) => updateSettings({ compression })}
                />

                <SegmentedControl<WatermarkOutputFormat>
                  label="File format"
                  value={settings.outputFormat}
                  options={[
                    { value: "original", label: "Original" },
                    { value: "jpeg", label: "JPEG" },
                    { value: "png", label: "PNG" },
                    { value: "webp", label: "WebP" },
                  ]}
                  onChange={(outputFormat) => updateSettings({ outputFormat })}
                />
                <p className="-mt-4 text-xs leading-5 text-[#242617]/45">
                  Original keeps JPEG, PNG or WebP. HEIC, TIFF, AVIF and other
                  readable formats are safely exported as JPEG.
                </p>

                <div className="rounded-2xl border border-[#242617]/10 bg-[#f4efe4]/45 p-4">
                  <label className="flex cursor-pointer items-start gap-3">
                    <input
                      type="checkbox"
                      checked={settings.resizeEnabled}
                      onChange={(event) =>
                        updateSettings({ resizeEnabled: event.target.checked })
                      }
                      className="mt-1 h-4 w-4 accent-[#b88a3b]"
                    />
                    <span>
                      <span className="block text-xs font-bold uppercase tracking-[0.14em] text-[#242617]">
                        Resize long edge
                      </span>
                      <span className="mt-1 block text-xs leading-5 text-[#242617]/45">
                        Smaller images are never enlarged.
                      </span>
                    </span>
                  </label>
                  {settings.resizeEnabled ? (
                    <label className="mt-4 block">
                      <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#242617]/50">
                        Maximum pixels
                      </span>
                      <input
                        type="number"
                        min={320}
                        max={12000}
                        step={100}
                        value={settings.maxLongEdge}
                        onChange={(event) =>
                          updateSettings({
                            maxLongEdge: Math.max(320, Number(event.target.value)),
                          })
                        }
                        className="mt-2 w-full rounded-xl border border-[#242617]/10 bg-white/60 px-4 py-3 text-sm outline-none focus:border-[#b88a3b]"
                      />
                    </label>
                  ) : null}
                </div>

                <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-[#242617]/10 bg-[#f4efe4]/45 p-4">
                  <input
                    type="checkbox"
                    checked={settings.preserveMetadata}
                    onChange={(event) =>
                      updateSettings({ preserveMetadata: event.target.checked })
                    }
                    className="mt-1 h-4 w-4 accent-[#b88a3b]"
                  />
                  <span>
                    <span className="block text-xs font-bold uppercase tracking-[0.14em] text-[#242617]">
                      Preserve metadata
                    </span>
                    <span className="mt-1 block text-xs leading-5 text-[#242617]/45">
                      Keeps available EXIF, ICC and descriptive metadata for JPEG,
                      PNG and WebP files. Orientation is safely normalized.
                    </span>
                  </span>
                </label>
              </div>
            </StudioSection>

            <section className="rounded-[1.75rem] bg-[#071321] p-5 text-[#f4efe4] shadow-[0_20px_55px_rgba(7,19,33,0.18)] sm:p-6">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#d5ad68]">
                    Ready to export
                  </p>
                  <p className="mt-2 text-sm text-[#f4efe4]/60">
                    {completedCount} of {photos.length} files complete
                  </p>
                </div>
                <FileImage className="h-8 w-8 text-[#d5ad68]/70" />
              </div>

              {photos.length > 0 ? (
                <div className="mt-5 h-2 overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-[#d5ad68] transition-[width] duration-300"
                    style={{
                      width: `${Math.round((completedCount / photos.length) * 100)}%`,
                    }}
                  />
                </div>
              ) : null}

              {globalError ? (
                <p className="mt-4 rounded-xl bg-red-950/45 px-4 py-3 text-xs leading-5 text-red-100">
                  {globalError}
                </p>
              ) : null}
              {notice ? (
                <p className="mt-4 rounded-xl bg-white/8 px-4 py-3 text-xs leading-5 text-[#f4efe4]/70">
                  {notice}
                </p>
              ) : null}

              <div className="mt-5 grid gap-3">
                {isProcessing ? (
                  <button
                    type="button"
                    onClick={() => {
                      cancelledRef.current = true;
                    }}
                    className="flex w-full items-center justify-center gap-2 rounded-full border border-white/25 px-5 py-4 text-[10px] font-bold uppercase tracking-[0.18em] transition hover:bg-white/10"
                  >
                    <X className="h-4 w-4" />
                    Stop after this photo
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={runProcessing}
                    disabled={!canProcess}
                    className="flex w-full items-center justify-center gap-2 rounded-full bg-[#d5ad68] px-5 py-4 text-[10px] font-bold uppercase tracking-[0.18em] text-[#071321] transition hover:bg-[#f4efe4] disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <RotateCcw className="h-4 w-4" />
                    Process {photos.length || ""} photos
                  </button>
                )}

                <button
                  type="button"
                  onClick={downloadZip}
                  disabled={processedPhotos.length === 0 || isZipping || isProcessing}
                  className="flex w-full items-center justify-center gap-2 rounded-full border border-white/25 px-5 py-4 text-[10px] font-bold uppercase tracking-[0.18em] transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-30"
                >
                  <Archive className="h-4 w-4" />
                  {isZipping ? "Building ZIP…" : "Download ZIP"}
                </button>
              </div>
            </section>
          </div>
        </div>
      ) : null}
    </div>
  );
}
