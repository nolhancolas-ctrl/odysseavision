"use client";

import { useEffect, useRef, useState } from "react";
import {
  decodeLocalImage,
  drawWatermarkedImage,
  fetchWatermarkBlob,
  type DecodedImage,
  type WatermarkAppearance,
} from "@/lib/admin/watermarkStudio";

type PreviewProps = {
  file: File;
  watermarkSource: string | File;
  appearance: WatermarkAppearance;
  compact?: boolean;
};

export function WatermarkPreview({ file, watermarkSource, appearance, compact = false }: PreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [photo, setPhoto] = useState<{ file: File; image: DecodedImage } | null>(null);
  const [mark, setMark] = useState<{ source: string | File; image: DecodedImage } | null>(null);
  const [error, setError] = useState<{ source: File | string; message: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    let decoded: DecodedImage | undefined;
    decodeLocalImage(file).then((image) => {
      decoded = image;
      if (cancelled) image.close();
      else setPhoto({ file, image });
    }).catch(() => {
      if (!cancelled) setError({ source: file, message: "This browser cannot preview this photo format." });
    });
    return () => { cancelled = true; decoded?.close(); };
  }, [file]);

  useEffect(() => {
    let cancelled = false;
    let decoded: DecodedImage | undefined;
    async function load() {
      try {
        const blob = typeof watermarkSource === "string"
          ? await fetchWatermarkBlob(watermarkSource) : watermarkSource;
        if (cancelled) return;
        decoded = await decodeLocalImage(blob);
        if (cancelled) decoded.close();
        else setMark({ source: watermarkSource, image: decoded });
      } catch {
        if (!cancelled) setError({ source: watermarkSource, message: "The watermark could not be loaded. Choose another logo." });
      }
    }
    void load();
    return () => { cancelled = true; decoded?.close(); };
  }, [watermarkSource]);

  const ready = photo?.file === file && mark?.source === watermarkSource;
  const currentError = error?.source === file || error?.source === watermarkSource ? error.message : "";

  useEffect(() => {
    if (!ready || !photo || !mark || !canvasRef.current) return;
    const scale = Math.min(1, 1400 / Math.max(photo.image.width, photo.image.height));
    drawWatermarkedImage(canvasRef.current, photo.image, mark.image, appearance, {
      width: Math.max(1, Math.round(photo.image.width * scale)),
      height: Math.max(1, Math.round(photo.image.height * scale)),
    });
  }, [ready, photo, mark, appearance]);

  return (
    <div className="flex min-h-56 w-full items-center justify-center rounded-2xl bg-[#071321] p-3 sm:p-5" aria-label={`Watermark preview: ${file.name}`}>
      {currentError ? (
        <p role="alert" className="max-w-sm p-5 text-center text-sm text-red-100">{currentError}</p>
      ) : !ready ? (
        <p role="status" className="p-8 text-sm text-white/65">Loading preview…</p>
      ) : null}
      <canvas ref={canvasRef} className={`${ready && !currentError ? "block" : "hidden"} ${compact ? "max-h-[280px]" : "max-h-[56dvh]"} h-auto w-auto max-w-full object-contain`} />
    </div>
  );
}
