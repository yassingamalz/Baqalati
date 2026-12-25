// The barcode reader must be served by the app itself, or scanning fails offline.
import { copyFileSync, mkdirSync } from "node:fs";

mkdirSync("public", { recursive: true });
copyFileSync(
  "node_modules/zxing-wasm/dist/reader/zxing_reader.wasm",
  "public/zxing_reader.wasm",
);
