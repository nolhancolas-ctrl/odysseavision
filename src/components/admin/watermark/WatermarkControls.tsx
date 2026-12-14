import type { ReactNode } from "react";
import type { WatermarkExportSettings } from "@/lib/admin/watermarkStudio";

export const controlButtonClass = "rounded-xl border border-[#242617]/15 px-4 py-3 text-xs font-semibold transition hover:border-[#b88a3b] disabled:cursor-not-allowed disabled:opacity-40";

export function StudioSection({ title, eyebrow, children }: { title: string; eyebrow: string; children: ReactNode }) {
  return (
    <section className="min-w-0 rounded-3xl border border-[#242617]/10 bg-white/45 p-5 sm:p-6">
      <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#b88a3b]">{eyebrow}</p>
      <h2 className="mt-2 font-serif text-3xl text-[#242617]">{title}</h2>
      <div className="mt-5">{children}</div>
    </section>
  );
}

export function RangeField({ label, value, min, max, step = 1, onChange }: {
  label: string; value: number; min: number; max: number; step?: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="block">
      <span className="flex justify-between gap-3 text-xs font-semibold text-[#242617]/65">
        <span>{label}</span><span>{Number(value.toFixed(2))}%</span>
      </span>
      <input type="range" min={min} max={max} step={step} value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="mt-3 w-full accent-[#b88a3b]" />
    </label>
  );
}

export function OptionButtons<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset>
      <legend className="text-xs font-semibold text-[#242617]/65">{label}</legend>
      <div className="mt-3 flex flex-wrap gap-2">
        {options.map((option) => (
          <button key={option.value} type="button" aria-pressed={value === option.value}
            onClick={() => onChange(option.value)}
            className={`${controlButtonClass} ${value === option.value ? "bg-[#071321] text-white" : "bg-white/40 text-[#242617]/65"}`}>
            {option.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function ExportControls({ settings, onChange }: {
  settings: WatermarkExportSettings; onChange: (patch: Partial<WatermarkExportSettings>) => void;
}) {
  return (
    <div className="space-y-6">
      <OptionButtons label="Compression" value={settings.compression}
        options={[{ value: "maximum", label: "Maximum quality" }, { value: "light", label: "Light" }, { value: "balanced", label: "Balanced" }]}
        onChange={(compression) => onChange({ compression })} />
      <OptionButtons label="File format" value={settings.outputFormat}
        options={[{ value: "original", label: "Original" }, { value: "jpeg", label: "JPEG" }, { value: "png", label: "PNG" }, { value: "webp", label: "WebP" }]}
        onChange={(outputFormat) => onChange({ outputFormat })} />
      <p className="text-xs leading-5 text-[#242617]/50">
        Original keeps JPEG, PNG or WebP. Other browser-readable formats become JPEG.
        PNG is lossless; compression quality applies to JPEG and WebP.
      </p>
      <div className="rounded-2xl border border-[#242617]/10 p-4">
        <label className="flex items-center gap-3 text-sm">
          <input type="checkbox" checked={settings.resizeEnabled}
            onChange={(event) => onChange({ resizeEnabled: event.target.checked })}
            className="h-4 w-4 accent-[#b88a3b]" />
          Resize long edge
        </label>
        {settings.resizeEnabled ? (
          <label className="mt-4 block text-xs text-[#242617]/65">
            Maximum pixels (smaller photos are never enlarged)
            <input type="number" min={320} max={12000} step={100} value={settings.maxLongEdge}
              onChange={(event) => onChange({ maxLongEdge: Math.min(12000, Math.max(320, Number(event.target.value) || 320)) })}
              className="mt-2 w-full rounded-xl border border-[#242617]/15 bg-white/60 px-4 py-3 text-sm" />
          </label>
        ) : null}
      </div>
      <label className="flex items-start gap-3 rounded-2xl border border-[#242617]/10 p-4 text-sm">
        <input type="checkbox" checked={settings.preserveMetadata}
          onChange={(event) => onChange({ preserveMetadata: event.target.checked })}
          className="mt-1 h-4 w-4 shrink-0 accent-[#b88a3b]" />
        <span>Preserve metadata<span className="mt-1 block text-xs leading-5 text-[#242617]/50">
          Keeps available EXIF, ICC and descriptive metadata in JPEG, PNG and WebP.
        </span></span>
      </label>
    </div>
  );
}
