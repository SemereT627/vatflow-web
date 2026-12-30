// Copies the receipt reader (tesseract.js) and its language data to public/ocr,
// so the browser loads them from our own site. Runs before `dev` and `build`.
import { cpSync, mkdirSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const reader = require.resolve("tesseract.js/package.json");
const core = dirname(createRequire(reader).resolve("tesseract.js-core/package.json"));
const out = join(import.meta.dirname, "../public/ocr");

mkdirSync(out, { recursive: true });
cpSync(join(dirname(reader), "dist/worker.min.js"), join(out, "worker.min.js"));
for (const file of readdirSync(core).filter((f) => f.endsWith("-lstm.wasm.js"))) cpSync(join(core, file), join(out, file));
for (const lang of ["eng", "amh"]) {
  const data = dirname(require.resolve(`@tesseract.js-data/${lang}/package.json`));
  cpSync(join(data, "4.0.0_best_int", `${lang}.traineddata.gz`), join(out, `${lang}.traineddata.gz`));
}
