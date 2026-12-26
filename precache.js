import {
  readFileSync,
  writeFileSync,
  readdirSync,
  unlinkSync,
  statSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { languages } from "./languages.js";
import { voices } from "./voices.js";
const books = JSON.parse(readFileSync("dist/books.json", "utf8"));
for (const code of Object.keys(languages)) {
  const file = `dist/intro/${code}.json`;
  const translated = ["hi", "en", "hr", "sa"].includes(code)
    ? null
    : JSON.parse(readFileSync(file, "utf8"));
  for (const b of books)
    b.lessons.forEach((lesson, i) => {
      const id = `${b.id}-${i}`;
      if (code === "sa") lesson.sa = lesson.sanskrit;
      if (translated) lesson[code] = translated[id];
      if (!lesson[code]) throw Error(`Missing passage: ${id} ${code}`);
      if (voices[code] && !statSync(`dist/intro/${id}-${code}.mp3`).size)
        throw Error("Missing narration");
    });
  if (voices[code] && !statSync(`dist/intro/welcome-${code}.mp3`).size)
    throw Error("Missing introduction");
  if (translated) unlinkSync(file);
}
writeFileSync("dist/books.json", JSON.stringify(books));
const files = readdirSync("dist", { recursive: true }).filter(
  (f) =>
    /\.(html|js|svg|css|woff2|png|json|webmanifest|txt)$/.test(f) &&
    f !== "sw.js" &&
    !f.includes("pdf.worker") &&
    !/[/\\]pdf-.*\.js$/.test(f),
);
const hash = createHash("sha256");
for (const file of files)
  hash.update(file).update(readFileSync("dist/" + file));
const assets = [
  "/",
  ...files
    .filter((f) => f !== "index.html")
    .map((f) => "/" + f.replaceAll("\\", "/").replace(/\.html$/, "")),
];
const code = readFileSync("sw.js", "utf8");
writeFileSync(
  "dist/sw.js",
  `const version='bookworm-${hash.update(code).digest("hex").slice(0, 16)}', files=${JSON.stringify(assets)};\n${code}`,
);
