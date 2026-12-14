export type WatermarkPosition =
  | "top-left"
  | "top-center"
  | "top-right"
  | "center-left"
  | "center"
  | "center-right"
  | "bottom-left"
  | "bottom-center"
  | "bottom-right";

export type WatermarkOutputFormat = "original" | "jpeg" | "png" | "webp";

export type WatermarkCompression = "maximum" | "light" | "balanced";

export type WatermarkAppearance = {
  position: WatermarkPosition;
  watermarkSize: number;
  opacity: number;
  margin: number;
  tone: "white" | "original";
};

export type WatermarkExportSettings = {
  resizeEnabled: boolean;
  maxLongEdge: number;
  compression: WatermarkCompression;
  outputFormat: WatermarkOutputFormat;
  preserveMetadata: boolean;
};

export type WatermarkStudioSettings = WatermarkAppearance & WatermarkExportSettings;

export type DecodedImage = {
  source: CanvasImageSource;
  width: number;
  height: number;
  close: () => void;
};

export type ProcessedWatermarkFile = {
  blob: Blob;
  filename: string;
  width: number;
  height: number;
  mimeType: string;
};

type MetadataBundle = {
  jpegSegments: Uint8Array[];
  pngChunks: Uint8Array[];
  webpChunks: Array<{ type: string; data: Uint8Array }>;
  exif?: Uint8Array;
};

const SUPPORTED_ENCODERS = new Set(["image/jpeg", "image/png", "image/webp"]);
const PNG_SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
const textEncoder = new TextEncoder();

const COMPRESSION_QUALITY: Record<WatermarkCompression, number> = {
  maximum: 1,
  light: 0.9,
  balanced: 0.8,
};

const MIME_EXTENSION: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

const crcTable = (() => {
  const table = new Uint32Array(256);

  for (let index = 0; index < 256; index += 1) {
    let value = index;

    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }

    table[index] = value >>> 0;
  }

  return table;
})();

function crc32(value: Uint8Array) {
  let crc = 0xffffffff;

  for (const byte of value) {
    crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }

  return (crc ^ 0xffffffff) >>> 0;
}

function concatBytes(parts: Uint8Array[]) {
  const length = parts.reduce((total, part) => total + part.length, 0);
  const output = new Uint8Array(length);
  let offset = 0;

  for (const part of parts) {
    output.set(part, offset);
    offset += part.length;
  }

  return output;
}

function toArrayBuffer(value: Uint8Array) {
  const copy = new Uint8Array(value.length);
  copy.set(value);
  return copy.buffer;
}

function readAscii(value: Uint8Array, offset: number, length: number) {
  return String.fromCharCode(...value.subarray(offset, offset + length));
}

function writeAscii(value: Uint8Array, offset: number, text: string) {
  for (let index = 0; index < text.length; index += 1) {
    value[offset + index] = text.charCodeAt(index);
  }
}

function isJpeg(value: Uint8Array) {
  return value.length > 3 && value[0] === 0xff && value[1] === 0xd8;
}

function isPng(value: Uint8Array) {
  return PNG_SIGNATURE.every((byte, index) => value[index] === byte);
}

function isWebp(value: Uint8Array) {
  return (
    value.length > 12 &&
    readAscii(value, 0, 4) === "RIFF" &&
    readAscii(value, 8, 4) === "WEBP"
  );
}

function normalizeExifOrientation(exif: Uint8Array) {
  const output = exif.slice();
  const hasExifPrefix =
    output.length >= 6 && readAscii(output, 0, 6) === "Exif\0\0";
  const tiffOffset = hasExifPrefix ? 6 : 0;

  if (output.length < tiffOffset + 8) return output;

  const byteOrder = readAscii(output, tiffOffset, 2);
  const littleEndian = byteOrder === "II";

  if (!littleEndian && byteOrder !== "MM") return output;

  const view = new DataView(output.buffer, output.byteOffset, output.byteLength);
  const magic = view.getUint16(tiffOffset + 2, littleEndian);

  if (magic !== 42) return output;

  const directoryOffset = view.getUint32(tiffOffset + 4, littleEndian);
  const directoryStart = tiffOffset + directoryOffset;

  if (directoryStart + 2 > output.length) return output;

  const entryCount = view.getUint16(directoryStart, littleEndian);

  for (let index = 0; index < entryCount; index += 1) {
    const entryOffset = directoryStart + 2 + index * 12;

    if (entryOffset + 12 > output.length) break;

    if (view.getUint16(entryOffset, littleEndian) !== 0x0112) continue;

    const type = view.getUint16(entryOffset + 2, littleEndian);
    const count = view.getUint32(entryOffset + 4, littleEndian);

    if (type === 3 && count === 1) {
      view.setUint16(entryOffset + 8, 1, littleEndian);
    }

    break;
  }

  return output;
}

function extractJpegMetadata(value: Uint8Array): MetadataBundle {
  const metadata: MetadataBundle = {
    jpegSegments: [],
    pngChunks: [],
    webpChunks: [],
  };
  let offset = 2;

  while (offset + 4 <= value.length && value[offset] === 0xff) {
    const marker = value[offset + 1];

    if (marker === 0xda || marker === 0xd9) break;
    if (marker === 0x00 || marker === 0xff) {
      offset += 1;
      continue;
    }

    const length = (value[offset + 2] << 8) | value[offset + 3];
    const segmentEnd = offset + 2 + length;

    if (length < 2 || segmentEnd > value.length) break;

    if (
      marker === 0xe1 ||
      marker === 0xe2 ||
      marker === 0xed ||
      marker === 0xfe
    ) {
      const segment = value.slice(offset, segmentEnd);
      const payload = segment.subarray(4);

      if (marker === 0xe1 && readAscii(payload, 0, 6) === "Exif\0\0") {
        const normalizedExif = normalizeExifOrientation(payload);
        segment.set(normalizedExif, 4);
        metadata.exif = normalizedExif;
      }

      metadata.jpegSegments.push(segment);
    }

    offset = segmentEnd;
  }

  return metadata;
}

function parsePngChunks(value: Uint8Array) {
  const chunks: Array<{ type: string; data: Uint8Array; raw: Uint8Array }> = [];
  let offset = PNG_SIGNATURE.length;

  while (offset + 12 <= value.length) {
    const view = new DataView(value.buffer, value.byteOffset + offset, 4);
    const length = view.getUint32(0, false);
    const end = offset + 12 + length;

    if (end > value.length) break;

    const type = readAscii(value, offset + 4, 4);
    chunks.push({
      type,
      data: value.slice(offset + 8, offset + 8 + length),
      raw: value.slice(offset, end),
    });
    offset = end;

    if (type === "IEND") break;
  }

  return chunks;
}

function makePngChunk(type: string, data: Uint8Array) {
  const output = new Uint8Array(12 + data.length);
  const view = new DataView(output.buffer);
  const typeBytes = textEncoder.encode(type);
  view.setUint32(0, data.length, false);
  output.set(typeBytes, 4);
  output.set(data, 8);
  view.setUint32(8 + data.length, crc32(concatBytes([typeBytes, data])), false);
  return output;
}

function extractPngMetadata(value: Uint8Array): MetadataBundle {
  const preservedTypes = new Set([
    "eXIf",
    "iCCP",
    "iTXt",
    "pHYs",
    "tEXt",
    "tIME",
    "zTXt",
  ]);
  const metadata: MetadataBundle = {
    jpegSegments: [],
    pngChunks: [],
    webpChunks: [],
  };

  for (const chunk of parsePngChunks(value)) {
    if (!preservedTypes.has(chunk.type)) continue;

    if (chunk.type === "eXIf") {
      const normalized = normalizeExifOrientation(chunk.data);
      metadata.exif = concatBytes([textEncoder.encode("Exif\0\0"), normalized]);
      metadata.pngChunks.push(makePngChunk("eXIf", normalized));
    } else {
      metadata.pngChunks.push(chunk.raw);
    }
  }

  return metadata;
}

function parseWebpChunks(value: Uint8Array) {
  const chunks: Array<{ type: string; data: Uint8Array }> = [];
  let offset = 12;

  while (offset + 8 <= value.length) {
    const type = readAscii(value, offset, 4);
    const view = new DataView(value.buffer, value.byteOffset + offset + 4, 4);
    const length = view.getUint32(0, true);
    const end = offset + 8 + length;

    if (end > value.length) break;
    chunks.push({ type, data: value.slice(offset + 8, end) });
    offset = end + (length % 2);
  }

  return chunks;
}

function extractWebpMetadata(value: Uint8Array): MetadataBundle {
  const metadata: MetadataBundle = {
    jpegSegments: [],
    pngChunks: [],
    webpChunks: [],
  };

  for (const chunk of parseWebpChunks(value)) {
    if (!new Set(["EXIF", "ICCP", "XMP "]).has(chunk.type)) continue;

    const data = chunk.type === "EXIF"
      ? normalizeExifOrientation(chunk.data)
      : chunk.data;
    metadata.webpChunks.push({ type: chunk.type, data });

    if (chunk.type === "EXIF") {
      metadata.exif = readAscii(data, 0, 6) === "Exif\0\0"
        ? data
        : concatBytes([textEncoder.encode("Exif\0\0"), data]);
    }
  }

  return metadata;
}

async function extractMetadata(file: File): Promise<MetadataBundle> {
  const empty: MetadataBundle = {
    jpegSegments: [],
    pngChunks: [],
    webpChunks: [],
  };

  try {
    const bytes = new Uint8Array(await file.arrayBuffer());

    if (isJpeg(bytes)) return extractJpegMetadata(bytes);
    if (isPng(bytes)) return extractPngMetadata(bytes);
    if (isWebp(bytes)) return extractWebpMetadata(bytes);
  } catch {
    return empty;
  }

  return empty;
}

function injectJpegMetadata(encoded: Uint8Array, metadata: MetadataBundle) {
  if (!isJpeg(encoded)) return encoded;

  let segments = metadata.jpegSegments;

  if (segments.length === 0 && metadata.exif) {
    const exif = normalizeExifOrientation(metadata.exif);
    const segment = new Uint8Array(4 + exif.length);
    const length = exif.length + 2;
    segment[0] = 0xff;
    segment[1] = 0xe1;
    segment[2] = (length >>> 8) & 0xff;
    segment[3] = length & 0xff;
    segment.set(exif, 4);
    segments = [segment];
  }

  if (segments.length === 0) return encoded;

  let insertionOffset = 2;

  if (encoded[2] === 0xff && encoded[3] === 0xe0 && encoded.length >= 6) {
    const length = (encoded[4] << 8) | encoded[5];
    insertionOffset = Math.min(encoded.length, 4 + length);
  }

  return concatBytes([
    encoded.slice(0, insertionOffset),
    ...segments,
    encoded.slice(insertionOffset),
  ]);
}

function injectPngMetadata(encoded: Uint8Array, metadata: MetadataBundle) {
  if (!isPng(encoded)) return encoded;

  let preservedChunks = metadata.pngChunks;

  if (preservedChunks.length === 0 && metadata.exif) {
    const exif = normalizeExifOrientation(metadata.exif);
    const tiff = readAscii(exif, 0, 6) === "Exif\0\0" ? exif.slice(6) : exif;
    preservedChunks = [makePngChunk("eXIf", tiff)];
  }

  if (preservedChunks.length === 0) return encoded;

  const replacedTypes = new Set(
    preservedChunks.map((chunk) => readAscii(chunk, 4, 4)),
  );
  const outputChunks = parsePngChunks(encoded)
    .filter((chunk) => !replacedTypes.has(chunk.type))
    .map((chunk) => chunk.raw);
  const header = outputChunks.shift();

  if (!header || readAscii(header, 4, 4) !== "IHDR") return encoded;

  return concatBytes([PNG_SIGNATURE, header, ...preservedChunks, ...outputChunks]);
}

function makeWebpChunk(type: string, data: Uint8Array) {
  const output = new Uint8Array(8 + data.length + (data.length % 2));
  const view = new DataView(output.buffer);
  writeAscii(output, 0, type);
  view.setUint32(4, data.length, true);
  output.set(data, 8);
  return output;
}

function makeWebpExtendedHeader(width: number, height: number, flags: number) {
  const data = new Uint8Array(10);
  data[0] = flags;
  const safeWidth = Math.max(1, width) - 1;
  const safeHeight = Math.max(1, height) - 1;
  data[4] = safeWidth & 0xff;
  data[5] = (safeWidth >>> 8) & 0xff;
  data[6] = (safeWidth >>> 16) & 0xff;
  data[7] = safeHeight & 0xff;
  data[8] = (safeHeight >>> 8) & 0xff;
  data[9] = (safeHeight >>> 16) & 0xff;
  return makeWebpChunk("VP8X", data);
}

function injectWebpMetadata(
  encoded: Uint8Array,
  metadata: MetadataBundle,
  width: number,
  height: number,
) {
  if (!isWebp(encoded)) return encoded;

  let metadataChunks = metadata.webpChunks;

  if (metadataChunks.length === 0 && metadata.exif) {
    metadataChunks = [{
      type: "EXIF",
      data: normalizeExifOrientation(metadata.exif),
    }];
  }

  if (metadataChunks.length === 0) return encoded;

  const metadataTypes = new Set(metadataChunks.map((chunk) => chunk.type));
  const sourceChunks = parseWebpChunks(encoded).filter(
    (chunk) => !metadataTypes.has(chunk.type),
  );
  const hasAlpha = sourceChunks.some(
    (chunk) => chunk.type === "ALPH" || chunk.type === "VP8L",
  );
  let flags = hasAlpha ? 0x10 : 0;

  if (metadataTypes.has("ICCP")) flags |= 0x20;
  if (metadataTypes.has("EXIF")) flags |= 0x08;
  if (metadataTypes.has("XMP ")) flags |= 0x04;

  const outputChunks: Uint8Array[] = [];
  const existingExtended = sourceChunks.find((chunk) => chunk.type === "VP8X");

  if (existingExtended) {
    const data = existingExtended.data.slice();
    data[0] |= flags;
    outputChunks.push(makeWebpChunk("VP8X", data));
  } else {
    outputChunks.push(makeWebpExtendedHeader(width, height, flags));
  }

  for (const chunk of metadataChunks) {
    if (chunk.type === "ICCP") {
      outputChunks.push(makeWebpChunk(chunk.type, chunk.data));
    }
  }

  for (const chunk of sourceChunks) {
    if (chunk.type !== "VP8X") {
      outputChunks.push(makeWebpChunk(chunk.type, chunk.data));
    }
  }

  for (const chunk of metadataChunks) {
    if (chunk.type !== "ICCP") {
      outputChunks.push(makeWebpChunk(chunk.type, chunk.data));
    }
  }

  const body = concatBytes([textEncoder.encode("WEBP"), ...outputChunks]);
  const output = new Uint8Array(8 + body.length);
  const view = new DataView(output.buffer);
  writeAscii(output, 0, "RIFF");
  view.setUint32(4, body.length, true);
  output.set(body, 8);
  return output;
}

function resolveOutputMime(file: File, format: WatermarkOutputFormat) {
  if (format === "jpeg") return "image/jpeg";
  if (format === "png") return "image/png";
  if (format === "webp") return "image/webp";

  const sourceType = file.type === "image/jpg" ? "image/jpeg" : file.type;
  return SUPPORTED_ENCODERS.has(sourceType) ? sourceType : "image/jpeg";
}

function replaceExtension(filename: string, extension: string) {
  const base = filename.replace(/\.[^.]+$/, "");
  return `${base}-watermarked.${extension}`;
}

function calculateOutputSize(
  width: number,
  height: number,
  settings: WatermarkStudioSettings,
) {
  if (!settings.resizeEnabled) return { width, height };

  const longEdge = Math.max(width, height);
  const target = Math.max(320, settings.maxLongEdge);
  const scale = Math.min(1, target / longEdge);

  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export function calculateWatermarkPosition(
  canvasWidth: number,
  canvasHeight: number,
  watermarkWidth: number,
  watermarkHeight: number,
  margin: number,
  position: WatermarkPosition,
) {
  const horizontal = position.split("-").at(-1);
  const vertical = position.split("-")[0];
  let x = margin;
  let y = margin;

  if (position === "center") {
    return {
      x: (canvasWidth - watermarkWidth) / 2,
      y: (canvasHeight - watermarkHeight) / 2,
    };
  }

  if (horizontal === "center") x = (canvasWidth - watermarkWidth) / 2;
  if (horizontal === "right") x = canvasWidth - watermarkWidth - margin;
  if (vertical === "center") y = (canvasHeight - watermarkHeight) / 2;
  if (vertical === "bottom") y = canvasHeight - watermarkHeight - margin;

  return { x, y };
}

// Preview and download share this renderer, including margins, size and color.
export function drawWatermarkedImage(
  canvas: HTMLCanvasElement,
  image: DecodedImage,
  watermark: DecodedImage,
  appearance: WatermarkAppearance,
  size: { width: number; height: number },
) {
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas is unavailable in this browser.");
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(image.source, 0, 0, canvas.width, canvas.height);

  const shortEdge = Math.min(canvas.width, canvas.height);
  const longEdge = shortEdge * (appearance.watermarkSize / 100);
  const scale = longEdge / Math.max(watermark.width, watermark.height);
  const width = Math.max(1, watermark.width * scale);
  const height = Math.max(1, watermark.height * scale);
  const point = calculateWatermarkPosition(
    canvas.width, canvas.height, width, height,
    shortEdge * (appearance.margin / 100), appearance.position,
  );

  const stamp = document.createElement("canvas");
  stamp.width = Math.max(1, Math.round(width));
  stamp.height = Math.max(1, Math.round(height));
  const stampContext = stamp.getContext("2d");
  if (!stampContext) throw new Error("Canvas is unavailable in this browser.");
  stampContext.drawImage(watermark.source, 0, 0, stamp.width, stamp.height);
  if (appearance.tone === "white") {
    stampContext.globalCompositeOperation = "source-in";
    stampContext.fillStyle = "#ffffff";
    stampContext.fillRect(0, 0, stamp.width, stamp.height);
  }
  context.save();
  context.globalAlpha = appearance.opacity / 100;
  context.shadowColor = "rgba(0,0,0,0.45)";
  context.shadowOffsetY = longEdge * (3 / 76);
  context.shadowBlur = longEdge * (10 / 76);
  context.drawImage(stamp, point.x, point.y, width, height);
  context.restore();
  stamp.width = 0;
  stamp.height = 0;
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality: number,
) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error(`This browser cannot export ${type}.`));
      },
      type,
      quality,
    );
  });
}

export async function decodeLocalImage(source: Blob): Promise<DecodedImage> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(source, {
        imageOrientation: "from-image",
      });

      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        close: () => bitmap.close(),
      };
    } catch {
      // Safari can decode some camera exports through <img> but not ImageBitmap.
    }
  }

  const url = URL.createObjectURL(source);
  const image = new Image();
  image.decoding = "async";
  image.src = url;

  try {
    await image.decode();
  } catch {
    URL.revokeObjectURL(url);
    throw new Error("This image format cannot be decoded by this browser.");
  }

  return {
    source: image,
    width: image.naturalWidth,
    height: image.naturalHeight,
    close: () => URL.revokeObjectURL(url),
  };
}

export async function fetchWatermarkBlob(source: string) {
  const response = await fetch(source, { cache: "force-cache" });

  if (!response.ok) {
    throw new Error("The selected watermark file could not be loaded.");
  }

  return response.blob();
}

export async function processWatermarkFile(
  file: File,
  watermark: DecodedImage,
  settings: WatermarkStudioSettings,
): Promise<ProcessedWatermarkFile> {
  const decoded = await decodeLocalImage(file);
  const canvas = document.createElement("canvas");

  try {
    const outputSize = calculateOutputSize(decoded.width, decoded.height, settings);
    drawWatermarkedImage(canvas, decoded, watermark, settings, outputSize);

    const mimeType = resolveOutputMime(file, settings.outputFormat);
    const quality = COMPRESSION_QUALITY[settings.compression];
    let blob = await canvasToBlob(canvas, mimeType, quality);

    if (blob.type && blob.type !== mimeType) {
      throw new Error(`This browser cannot export ${mimeType}.`);
    }

    if (settings.preserveMetadata) {
      const metadata = await extractMetadata(file);
      const encoded = new Uint8Array(await blob.arrayBuffer());
      let output: Uint8Array<ArrayBufferLike> = encoded;

      if (mimeType === "image/jpeg") {
        output = injectJpegMetadata(encoded, metadata);
      } else if (mimeType === "image/png") {
        output = injectPngMetadata(encoded, metadata);
      } else if (mimeType === "image/webp") {
        output = injectWebpMetadata(
          encoded,
          metadata,
          canvas.width,
          canvas.height,
        );
      }

      if (output !== encoded) {
        blob = new Blob([toArrayBuffer(output)], { type: mimeType });
      }
    }

    return {
      blob,
      filename: replaceExtension(file.name, MIME_EXTENSION[mimeType] || "jpg"),
      width: canvas.width,
      height: canvas.height,
      mimeType,
    };
  } finally {
    canvas.width = 0;
    canvas.height = 0;
    decoded.close();
  }
}

function createZipLocalHeader(
  filename: Uint8Array,
  crc: number,
  size: number,
  date: Date,
) {
  const output = new Uint8Array(30 + filename.length);
  const view = new DataView(output.buffer);
  const dosTime =
    (date.getHours() << 11) |
    (date.getMinutes() << 5) |
    Math.floor(date.getSeconds() / 2);
  const dosDate =
    ((date.getFullYear() - 1980) << 9) |
    ((date.getMonth() + 1) << 5) |
    date.getDate();

  view.setUint32(0, 0x04034b50, true);
  view.setUint16(4, 20, true);
  view.setUint16(6, 0x0800, true);
  view.setUint16(8, 0, true);
  view.setUint16(10, dosTime, true);
  view.setUint16(12, dosDate, true);
  view.setUint32(14, crc, true);
  view.setUint32(18, size, true);
  view.setUint32(22, size, true);
  view.setUint16(26, filename.length, true);
  view.setUint16(28, 0, true);
  output.set(filename, 30);

  return { output, dosTime, dosDate };
}

function createZipCentralHeader(
  filename: Uint8Array,
  crc: number,
  size: number,
  offset: number,
  dosTime: number,
  dosDate: number,
) {
  const output = new Uint8Array(46 + filename.length);
  const view = new DataView(output.buffer);
  view.setUint32(0, 0x02014b50, true);
  view.setUint16(4, 20, true);
  view.setUint16(6, 20, true);
  view.setUint16(8, 0x0800, true);
  view.setUint16(10, 0, true);
  view.setUint16(12, dosTime, true);
  view.setUint16(14, dosDate, true);
  view.setUint32(16, crc, true);
  view.setUint32(20, size, true);
  view.setUint32(24, size, true);
  view.setUint16(28, filename.length, true);
  view.setUint16(30, 0, true);
  view.setUint16(32, 0, true);
  view.setUint16(34, 0, true);
  view.setUint16(36, 0, true);
  view.setUint32(38, 0, true);
  view.setUint32(42, offset, true);
  output.set(filename, 46);
  return output;
}

export async function buildWatermarkZip(
  files: Array<{ blob: Blob; filename: string }>,
) {
  // This lightweight writer uses classic ZIP headers, not ZIP64.
  const estimatedSize = files.reduce((total, file) =>
    total + file.blob.size + textEncoder.encode(file.filename).length * 2 + 120, 22);
  if (files.length > 65535 || estimatedSize >= 0xffffffff) {
    throw new Error("This ZIP would exceed 4 GB. Download individual photos or export a smaller batch.");
  }
  const localParts: BlobPart[] = [];
  const centralParts: Uint8Array[] = [];
  const usedNames = new Set<string>();
  let localOffset = 0;

  for (const file of files) {
    const data = new Uint8Array(await file.blob.arrayBuffer());
    let uniqueName = file.filename;
    let suffix = 2;
    while (usedNames.has(uniqueName.toLowerCase())) {
      const dot = file.filename.lastIndexOf(".");
      uniqueName = dot > 0
        ? `${file.filename.slice(0, dot)} (${suffix++})${file.filename.slice(dot)}`
        : `${file.filename} (${suffix++})`;
    }
    usedNames.add(uniqueName.toLowerCase());
    const filename = textEncoder.encode(uniqueName);
    const checksum = crc32(data);
    const local = createZipLocalHeader(
      filename,
      checksum,
      data.length,
      new Date(),
    );
    localParts.push(toArrayBuffer(local.output), file.blob);
    centralParts.push(
      createZipCentralHeader(
        filename,
        checksum,
        data.length,
        localOffset,
        local.dosTime,
        local.dosDate,
      ),
    );
    localOffset += local.output.length + data.length;
  }

  const centralSize = centralParts.reduce(
    (total, part) => total + part.length,
    0,
  );
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(4, 0, true);
  endView.setUint16(6, 0, true);
  endView.setUint16(8, files.length, true);
  endView.setUint16(10, files.length, true);
  endView.setUint32(12, centralSize, true);
  endView.setUint32(16, localOffset, true);
  endView.setUint16(20, 0, true);

  return new Blob([
    ...localParts,
    ...centralParts.map(toArrayBuffer),
    toArrayBuffer(end),
  ], {
    type: "application/zip",
  });
}

export function downloadLocalBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}
