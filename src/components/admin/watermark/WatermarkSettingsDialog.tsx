"use client";

import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import type { WatermarkPhoto } from "@/lib/admin/watermarkBatch";
import type { WatermarkAppearance, WatermarkPosition } from "@/lib/admin/watermarkStudio";
import { OptionButtons, RangeField, controlButtonClass } from "./WatermarkControls";
import { WatermarkPreview } from "./WatermarkPreview";
import styles from "./WatermarkStudio.module.css";

export type WatermarkOwner = "andrew" | "morgane" | "custom";
const POSITIONS: Array<{ value: WatermarkPosition; label: string }> = [
  { value: "top-left", label: "Top left" }, { value: "top-center", label: "Top center" }, { value: "top-right", label: "Top right" },
  { value: "center-left", label: "Center left" }, { value: "center", label: "Center" }, { value: "center-right", label: "Center right" },
  { value: "bottom-left", label: "Bottom left" }, { value: "bottom-center", label: "Bottom center" }, { value: "bottom-right", label: "Bottom right" },
];

type Props = {
  photos: WatermarkPhoto[];
  selected: WatermarkPhoto;
  appearance: WatermarkAppearance;
  watermarkSource: string | File;
  owner: WatermarkOwner;
  customName?: string;
  disabled: boolean;
  onSelect: (id: string) => void;
  onChange: (patch: Partial<WatermarkAppearance>) => void;
  onOwnerChange: (owner: WatermarkOwner) => void;
  onCustomWatermark: (file: File) => void;
  onReset: () => void;
  onApplyAll: () => void;
  onClose: () => void;
};

export function WatermarkSettingsDialog({
  photos, selected, appearance, watermarkSource, owner, customName, disabled,
  onSelect, onChange, onOwnerChange, onCustomWatermark, onReset, onApplyAll, onClose,
}: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const index = photos.findIndex((photo) => photo.id === selected.id);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const previousOverflow = document.body.style.overflow;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    document.body.style.overflow = "hidden";
    dialog.showModal();
    return () => {
      dialog.close();
      document.body.style.overflow = previousOverflow;
      if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
    };
  }, []);

  return createPortal(
    <dialog ref={dialogRef} aria-labelledby="watermark-dialog-title" className={styles.dialog}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const rect = event.currentTarget.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) onClose();
      }}>
      <div className={styles.dialogContent}>
        <header className="flex shrink-0 items-center justify-between gap-4 border-b border-[#242617]/10 px-5 py-4 sm:px-7">
          <div className="min-w-0">
            <h2 id="watermark-dialog-title" className="font-serif text-3xl">Watermark settings</h2>
            <p className="mt-1 truncate text-sm text-[#242617]/55">{selected.file.name} · Photo {index + 1} of {photos.length}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close watermark settings" className="shrink-0 rounded-full bg-[#071321] p-3 text-white"><X className="h-5 w-5" /></button>
        </header>
        <div className={styles.dialogBody}>
          <div className={styles.dialogPreview}>
            <WatermarkPreview file={selected.file} watermarkSource={watermarkSource} appearance={appearance} />
            <div className="my-4 flex items-center justify-between gap-3">
              <button type="button" aria-label="Previous photo" disabled={index === 0} onClick={() => onSelect(photos[index - 1].id)} className={controlButtonClass}><ChevronLeft className="h-4 w-4" /></button>
              <p className="text-center text-xs text-[#242617]/55">Changes are saved automatically for this photo.</p>
              <button type="button" aria-label="Next photo" disabled={index === photos.length - 1} onClick={() => onSelect(photos[index + 1].id)} className={controlButtonClass}><ChevronRight className="h-4 w-4" /></button>
            </div>
            <div className="flex gap-2 overflow-x-auto pb-2" aria-label="Select a photo to edit">
              {photos.map((photo) => (
                <button key={photo.id} type="button" onClick={() => onSelect(photo.id)} aria-label={`Edit ${photo.file.name}`} aria-pressed={photo.id === selected.id}
                  className={`h-16 w-20 shrink-0 overflow-hidden rounded-lg border-2 ${photo.id === selected.id ? "border-[#b88a3b]" : "border-transparent"}`}>
                  <img src={photo.previewUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          </div>
          <div className={styles.dialogSettings}>
            <fieldset disabled={disabled} className="min-w-0 space-y-6 disabled:opacity-50">
              <legend className="sr-only">Watermark appearance for the selected photo</legend>
              <div className="rounded-xl bg-[#b88a3b]/10 px-4 py-3 text-xs leading-5">Position, size, opacity and color apply only to the selected photo.</div>
              <fieldset>
                <legend className="text-xs font-semibold text-[#242617]/65">Position</legend>
                <div className="mt-3 grid grid-cols-3 gap-2">
                  {POSITIONS.map((position) => (
                    <button key={position.value} type="button" title={position.label} aria-label={position.label} aria-pressed={appearance.position === position.value}
                      onClick={() => onChange({ position: position.value })}
                      className={`rounded-xl border px-1 py-3 text-[10px] ${appearance.position === position.value ? "border-[#071321] bg-[#071321] text-white" : "border-[#242617]/15"}`}>
                      {position.label}
                    </button>
                  ))}
                </div>
              </fieldset>
              <RangeField label="Size" min={5} max={40} value={appearance.watermarkSize} onChange={(watermarkSize) => onChange({ watermarkSize })} />
              <RangeField label="Opacity" min={10} max={100} value={appearance.opacity} onChange={(opacity) => onChange({ opacity })} />
              <RangeField label="Edge margin" min={0} max={15} step={0.01} value={appearance.margin} onChange={(margin) => onChange({ margin })} />
              <OptionButtons label="Logo color" value={appearance.tone} options={[{ value: "white", label: "White (website default)" }, { value: "original", label: "Original colors" }]} onChange={(tone) => onChange({ tone })} />
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={onReset} className={controlButtonClass}>Reset this photo</button>
                <button type="button" onClick={onApplyAll} className={controlButtonClass}>Apply to all photos</button>
              </div>
              <div className="space-y-4 border-t border-[#242617]/15 pt-5">
                <OptionButtons label="Watermark logo · entire batch" value={owner}
                  options={[{ value: "andrew", label: "Andrew" }, { value: "morgane", label: "Morgane" }, ...(customName ? [{ value: "custom" as const, label: "Custom" }] : [])]}
                  onChange={onOwnerChange} />
                <label className="block text-xs text-[#242617]/65">Custom logo (session only)
                  <input type="file" accept="image/*,.svg" className="mt-2 block w-full min-w-0 text-xs" onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) onCustomWatermark(file);
                    event.target.value = "";
                  }} />
                </label>
              </div>
            </fieldset>
          </div>
        </div>
        <footer className="flex shrink-0 justify-end border-t border-[#242617]/10 px-5 py-3">
          <button type="button" onClick={onClose} className="rounded-full bg-[#242617] px-7 py-3 text-xs font-bold uppercase tracking-wider text-white">Done</button>
        </footer>
      </div>
    </dialog>, document.body,
  );
}
