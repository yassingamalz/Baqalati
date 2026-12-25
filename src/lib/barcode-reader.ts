import { normalizeEan } from "./ean";

const FORMATS = ["ean_13", "ean_8", "upc_a"] as const;

type Detector = {
  detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]>;
};
type NativeDetector = {
  new (options: { formats: readonly string[] }): Detector;
  getSupportedFormats(): Promise<string[]>;
};

/** Android's Chrome reads barcodes by itself; iPhones need our own reader. */
async function createDetector(): Promise<Detector> {
  const Native = (window as { BarcodeDetector?: NativeDetector })
    .BarcodeDetector;
  if (Native) {
    const supported = await Native.getSupportedFormats().catch((): string[] => []);
    if (FORMATS.every((format) => supported.includes(format))) {
      return new Native({ formats: FORMATS });
    }
  }
  const { BarcodeDetector, prepareZXingModule } = await import(
    "barcode-detector/ponyfill"
  );
  prepareZXingModule({
    overrides: { locateFile: () => "/zxing_reader.wasm" },
  });
  return new BarcodeDetector({ formats: [...FORMATS] });
}

let detector: Promise<Detector> | undefined;

/** Loads the reader ahead of time. A failed download is tried again later. */
export function prepareReader() {
  detector ??= createDetector().catch((error) => {
    detector = undefined;
    throw error;
  });
  return detector;
}

export async function readBarcode(video: HTMLVideoElement) {
  for (const { rawValue } of await (await prepareReader()).detect(video)) {
    const ean = normalizeEan(rawValue);
    if (ean) return ean;
  }
  return null;
}
