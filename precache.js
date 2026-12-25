import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
const files = readdirSync("dist", { recursive: true }).filter(
  (f) =>
    /\.(html|js|svg|css|woff2|png|json|webmanifest|txt)$/.test(f) &&
    f !== "sw.js" &&
    !f.includes("pdf.worker"),
);
const hash = createHash("sha256");
for (const file of files)
  hash.update(file).update(readFileSync("dist/" + file));
const assets = [
  "/",
  ...files
    .filter((f) => f !== "index.html")
    .map((f) => "/" + f.replaceAll("\\", "/")),
];
const code = readFileSync("sw.js", "utf8");
writeFileSync(
  "dist/sw.js",
  `const version='bookworm-${hash.update(code).digest("hex").slice(0, 16)}', files=${JSON.stringify(assets)};\n${code}`,
);
