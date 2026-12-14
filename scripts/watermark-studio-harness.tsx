// Isolated browser fixture: exercises the real studio without admin credentials or a database.
import { createRoot } from "react-dom/client";
import { WatermarkStudio } from "../src/components/admin/watermark/WatermarkStudio";
import "../src/app/globals.css";

createRoot(document.getElementById("root")!).render(
  <main className="mx-auto max-w-[1300px] p-5">
    <WatermarkStudio watermarkSources={{ andrew: "/mark.svg", morgane: "/mark.svg" }} defaultOwner="andrew" />
  </main>,
);
