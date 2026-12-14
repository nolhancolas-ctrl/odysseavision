import { WatermarkStudio } from "@/components/admin/watermark/WatermarkStudio";
import { getSeoSettings } from "@/lib/content/seo";

export const dynamic = "force-dynamic";

export default async function AdminWatermarkPage() {
  const seo = await getSeoSettings();

  return (
    <div className="space-y-8">
      <section className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.24em] text-[#b88a3b]">
            Photo tools
          </p>
          <h1 className="mt-3 font-serif text-5xl uppercase leading-none text-[#242617] md:text-6xl">
            Add watermark
          </h1>
          <p className="mt-4 max-w-3xl text-sm leading-6 text-[#242617]/55">
            Apply an Andrew, Morgane or temporary custom watermark to a finished
            photo batch. Resize, compress and export locally without storing the
            originals on the website.
          </p>
        </div>

        <div className="rounded-2xl border border-[#596044]/20 bg-[#596044]/8 px-5 py-4 text-xs leading-5 text-[#3d432f]">
          <span className="font-bold uppercase tracking-[0.14em]">Private workflow</span>
          <br />
          Files remain on this device.
        </div>
      </section>

      <WatermarkStudio
        watermarkSources={{
          andrew: seo.watermarks.andrewSrc,
          morgane: seo.watermarks.morganeSrc,
        }}
        defaultOwner={seo.watermarks.defaultOwner}
      />
    </div>
  );
}
