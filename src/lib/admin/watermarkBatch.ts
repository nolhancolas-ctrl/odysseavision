import { PHOTO_WATERMARK_CONFIG } from "../watermark";
import type {
  ProcessedWatermarkFile,
  WatermarkAppearance,
  WatermarkExportSettings,
} from "./watermarkStudio";

export const MAX_WATERMARK_FILES = 100;
export const DEFAULT_WATERMARK_APPEARANCE: WatermarkAppearance = {
  position: "bottom-right",
  watermarkSize: PHOTO_WATERMARK_CONFIG.ratio * 100,
  opacity: PHOTO_WATERMARK_CONFIG.opacity * 100,
  margin: PHOTO_WATERMARK_CONFIG.ratio * PHOTO_WATERMARK_CONFIG.marginRatio * 100,
  tone: "white",
};
export const DEFAULT_EXPORT_SETTINGS: WatermarkExportSettings = {
  resizeEnabled: false,
  maxLongEdge: 2400,
  compression: "maximum",
  outputFormat: "original",
  preserveMetadata: true,
};

export type WatermarkPhoto = {
  id: string;
  file: File;
  previewUrl: string;
  appearance?: WatermarkAppearance;
  status: "ready" | "processing" | "complete" | "error";
  output?: ProcessedWatermarkFile;
  error?: string;
};
export type WatermarkBatch = {
  photos: WatermarkPhoto[];
  selectedId: string | null;
};
export const EMPTY_WATERMARK_BATCH: WatermarkBatch = { photos: [], selectedId: null };

type BatchAction =
  | { type: "add"; photos: WatermarkPhoto[] }
  | { type: "select"; id: string }
  | { type: "remove"; id: string }
  | { type: "clear" }
  | { type: "appearance"; id: string; patch: Partial<WatermarkAppearance> }
  | { type: "reset-appearance"; id: string }
  | { type: "apply-to-all"; appearance: WatermarkAppearance }
  | { type: "invalidate-all" }
  | { type: "processing"; id: string }
  | { type: "complete"; id: string; output: ProcessedWatermarkFile }
  | { type: "error"; id: string; error: string };

function invalidate(photo: WatermarkPhoto): WatermarkPhoto {
  return { ...photo, status: "ready", output: undefined, error: undefined };
}

// Pure transitions keep selection, per-photo edits and generated files consistent.
export function watermarkBatchReducer(state: WatermarkBatch, action: BatchAction): WatermarkBatch {
  if (action.type === "clear") return EMPTY_WATERMARK_BATCH;
  if (action.type === "add") {
    const ids = new Set(state.photos.map((photo) => photo.id));
    const additions = action.photos.filter((photo) => {
      if (ids.has(photo.id)) return false;
      ids.add(photo.id);
      return true;
    }).slice(0, MAX_WATERMARK_FILES - state.photos.length);
    const photos = [...state.photos, ...additions];
    return { photos, selectedId: state.selectedId ?? photos[0]?.id ?? null };
  }
  if (action.type === "select") {
    return state.photos.some((photo) => photo.id === action.id)
      ? { ...state, selectedId: action.id } : state;
  }
  if (action.type === "remove") {
    const index = state.photos.findIndex((photo) => photo.id === action.id);
    const photos = state.photos.filter((photo) => photo.id !== action.id);
    return {
      photos,
      selectedId: state.selectedId === action.id
        ? photos[Math.min(index, photos.length - 1)]?.id ?? null : state.selectedId,
    };
  }
  return {
    ...state,
    photos: state.photos.map((photo) => {
      if (action.type === "invalidate-all") return invalidate(photo);
      if (action.type === "apply-to-all") {
        return { ...invalidate(photo), appearance: { ...action.appearance } };
      }
      if (photo.id !== action.id) return photo;
      switch (action.type) {
        case "appearance":
          return {
            ...invalidate(photo),
            appearance: { ...(photo.appearance ?? DEFAULT_WATERMARK_APPEARANCE), ...action.patch },
          };
        case "reset-appearance":
          return { ...invalidate(photo), appearance: undefined };
        case "processing":
          return { ...photo, status: "processing", error: undefined };
        case "complete":
          return { ...photo, status: "complete", output: action.output, error: undefined };
        case "error":
          return { ...photo, status: "error", output: undefined, error: action.error };
      }
    }),
  };
}
